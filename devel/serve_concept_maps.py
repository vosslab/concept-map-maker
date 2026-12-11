#!/usr/bin/env python3
"""Render CSV concept maps through a local API using the standard preview server."""

from __future__ import annotations

# Standard Library
import argparse
import functools
import http.client
import http.server
import json
import os
import pathlib
import signal
import socket
import subprocess
import sys
import time
import urllib.parse


RENDER_PATH = '/render'
RENDER_TIMEOUT_SECONDS = 45
PREVIEW_START_TIMEOUT_SECONDS = 60


#============================================
def parse_args() -> argparse.Namespace:
	"""Parse the preview server's small public command-line interface.

	Returns:
		The loopback API port and the app preview port.
	"""
	parser = argparse.ArgumentParser(
		description='Render SVG or PDF using a running Concept Map Maker preview.',
	)
	parser.add_argument(
		'-p', '--port',
		dest='port',
		required=True,
		type=int,
		help='Loopback TCP port for the render API.',
	)
	parser.add_argument(
		'--app-port',
		dest='app_port',
		required=True,
		type=int,
		help='Port served by run_web_server.sh.',
	)
	parser.add_argument(
		'--start-preview',
		action='store_true',
		help='Start and stop the vendored preview server for this API session.',
	)
	args = parser.parse_args()
	if args.port < 1 or args.port > 65535:
		parser.error('--port must be between 1 and 65535.')
	if args.app_port < 1 or args.app_port > 65535:
		parser.error('--app-port must be between 1 and 65535.')
	if args.port == args.app_port:
		parser.error('--port and --app-port must be different.')
	return args


#============================================
def get_renderer_path() -> pathlib.Path:
	"""Return the Node renderer adapter located beside this server script.

	Returns:
		Absolute path to the renderer adapter.
	"""
	server_path = pathlib.Path(__file__).resolve()
	renderer_path = server_path.with_name('render_concept_map.mjs')
	return renderer_path


#============================================
def get_repository_root() -> pathlib.Path:
	"""Return the repository root so the adapter sees the installed Node tools.

	Returns:
		Absolute path to the Concept Map Maker repository root.
	"""
	repository_root = pathlib.Path(__file__).resolve().parent.parent
	return repository_root


#============================================
def check_preview_port(app_port: int) -> None:
	"""Fail before starting a preview on an occupied loopback port.

	Args:
		app_port: TCP port requested for the vendored preview launcher.

	Raises:
		RuntimeError: When another process already accepts loopback connections.
	"""
	try:
		with socket.create_connection(('127.0.0.1', app_port), timeout=0.2):
			raise RuntimeError(
				f'Preview port {app_port} is already in use. Choose another --app-port.',
			)
	except ConnectionRefusedError:
		return
	except TimeoutError:
		raise RuntimeError(
			f'Preview port {app_port} did not respond. Choose another --app-port.',
		) from None


#============================================
def stop_preview(preview_process: subprocess.Popen[bytes] | None) -> None:
	"""Stop the preview process started by this API server.

	Args:
		preview_process: The vendored launcher process owned by this server.
	"""
	if preview_process is None or preview_process.poll() is not None:
		return
	preview_process.terminate()
	try:
		preview_process.wait(timeout=5)
	except subprocess.TimeoutExpired:
		# The preview and its children live in the process group created for this run.
		os.killpg(preview_process.pid, signal.SIGKILL)
		preview_process.wait()


#============================================
def wait_for_preview(preview_process: subprocess.Popen[bytes], app_port: int) -> None:
	"""Wait until the vendored preview answers an HTTP request.

	Args:
		preview_process: The child process started from run_web_server.sh.
		app_port: Local preview port to probe.

	Raises:
		RuntimeError: When the preview exits or fails to become ready promptly.
	"""
	deadline = time.monotonic() + PREVIEW_START_TIMEOUT_SECONDS
	while time.monotonic() < deadline:
		if preview_process.poll() is not None:
			raise RuntimeError('The vendored preview server exited before becoming ready.')
		connection = http.client.HTTPConnection('127.0.0.1', app_port, timeout=1)
		try:
			connection.request('GET', '/')
			with connection.getresponse() as response:
				if response.status == 200:
					return
		except (OSError, http.client.HTTPException):
			# Startup includes rebuilding the static preview before it accepts HTTP.
			pass
		finally:
			connection.close()
		time.sleep(0.1)
	raise RuntimeError(
		f'The vendored preview server did not answer on port {app_port} within '
		f'{PREVIEW_START_TIMEOUT_SECONDS} seconds.',
	)


#============================================
def start_preview(app_port: int, log_fd: int | None = None) -> subprocess.Popen[bytes]:
	"""Launch the unchanged preview script in its own process group.

	Args:
		app_port: TCP port passed to run_web_server.sh through its PORT setting.
		log_fd: Optional batch log for build output and preview requests.

	Returns:
		The owned preview process.

	Raises:
		RuntimeError: When the port is occupied or the preview cannot start.
	"""
	check_preview_port(app_port)
	repository_root = get_repository_root()
	preview_path = repository_root / 'run_web_server.sh'
	if not preview_path.is_file():
		raise RuntimeError(f'Vendored preview launcher is missing: {preview_path}')
	environment = os.environ.copy()
	environment['PORT'] = str(app_port)
	preview_process = subprocess.Popen(
		[str(preview_path)],
		cwd=repository_root,
		env=environment,
		stdin=subprocess.DEVNULL,
		stdout=log_fd,
		stderr=log_fd,
		start_new_session=True,
	)
	return preview_process


#============================================
def stop_on_signal(_signal_number: int, _frame: object) -> None:
	"""Route termination signals through the preview-cleanup path."""
	raise KeyboardInterrupt


#============================================
def format_renderer_diagnostic(stderr: bytes) -> str:
	"""Convert a renderer diagnostic into a concise JSON-safe error message.

	Args:
		stderr: UTF-8 diagnostic bytes written by the renderer adapter.

	Returns:
		A useful error message for the local HTTP client.
	"""
	diagnostic = stderr.decode('utf-8', errors='replace').strip()
	if diagnostic == '':
		diagnostic = 'The renderer did not report a diagnostic.'
	return diagnostic


#============================================
class ConceptMapRequestHandler(http.server.BaseHTTPRequestHandler):
	"""Accept CSV rendering at ``POST /render``."""

	def __init__(self, *args, app_url: str, **kwargs) -> None:
		self.app_url = app_url
		super().__init__(*args, **kwargs)

	def send_json(self, status_code: int, payload: dict[str, str]) -> None:
		"""Write a JSON response with no cacheable render state.

		Args:
			status_code: HTTP response status.
			payload: Machine-readable response fields.
		"""
		body = json.dumps(payload, ensure_ascii=True).encode('utf-8')
		self.send_response(status_code)
		self.send_header('Content-Type', 'application/json; charset=utf-8')
		self.send_header('Content-Length', str(len(body)))
		self.send_header('Cache-Control', 'no-store')
		self.end_headers()
		self.wfile.write(body)

	#============================================
	def read_csv_request(self) -> bytes | None:
		"""Read and validate the complete UTF-8 CSV request body.

		Returns:
			The original UTF-8 CSV bytes, or ``None`` after an error response.
		"""
		if self.headers.get_content_type() != 'text/csv':
			self.send_json(415, {'error': 'POST /render requires Content-Type: text/csv.'})
			return None
		content_length_text = self.headers.get('Content-Length')
		if content_length_text is None:
			self.send_json(411, {'error': 'POST /render requires a Content-Length header.'})
			return None
		try:
			content_length = int(content_length_text)
		except ValueError:
			self.send_json(400, {'error': 'Content-Length must be an integer.'})
			return None
		if content_length < 0:
			self.send_json(400, {'error': 'Content-Length cannot be negative.'})
			return None
		csv_bytes = self.rfile.read(content_length)
		if len(csv_bytes) != content_length:
			self.send_json(400, {'error': 'Request body ended before its Content-Length.'})
			return None
		try:
			csv_bytes.decode('utf-8')
		except UnicodeDecodeError:
			self.send_json(400, {'error': 'CSV input must use UTF-8 encoding.'})
			return None
		return csv_bytes

	#============================================
	def get_render_options(self) -> tuple[str, str | None] | None:
		"""Read the output format and any PDF page size from the request query.

		Returns:
			The format and optional page size, or ``None`` after an error response.
		"""
		request_url = urllib.parse.urlsplit(self.path)
		query_values = urllib.parse.parse_qs(request_url.query, keep_blank_values=True)
		formats = query_values.get('format', [])
		if len(formats) != 1 or formats[0] not in ('svg', 'pdf'):
			self.send_json(
				400,
				{'error': 'POST /render requires exactly one query value: format=svg or format=pdf.'},
			)
			return None
		output_format = formats[0]
		if 'page' not in query_values:
			return output_format, None
		if output_format != 'pdf' or query_values['page'] != ['letter']:
			self.send_json(400, {'error': 'Use page=letter with format=pdf.'})
			return None
		return output_format, 'letter'

	#============================================
	def render_csv(
		self, csv_bytes: bytes, output_format: str, page_size: str | None,
	) -> tuple[bytes, bytes, int] | None:
		"""Run the established Node renderer with CSV on standard input.

		Args:
			csv_bytes: UTF-8 CSV content received from the local client.
			output_format: Requested ``svg`` or ``pdf`` artifact format.
			page_size: Optional physical page size for PDF output.

		Returns:
			Renderer stdout, stderr, and exit status; ``None`` if it cannot start.
		"""
		renderer_path = get_renderer_path()
		if not renderer_path.is_file():
			self.send_json(500, {'error': f'Renderer adapter is missing: {renderer_path}'})
			return None
		command = [
			'node',
			'--import',
			'tsx',
			str(renderer_path),
			self.app_url,
			output_format,
		]
		if page_size is not None:
			command.append(page_size)
		try:
			completed_process = subprocess.run(
				command,
				cwd=get_repository_root(),
				input=csv_bytes,
				stdout=subprocess.PIPE,
				stderr=subprocess.PIPE,
				check=False,
				timeout=RENDER_TIMEOUT_SECONDS,
			)
		except subprocess.TimeoutExpired:
			self.send_json(
				500,
				{'error': f'Local renderer timed out after {RENDER_TIMEOUT_SECONDS} seconds.'},
			)
			return None
		except OSError as error:
			self.send_json(500, {'error': f'Could not start the local renderer: {error}'})
			return None
		render_result = (
			completed_process.stdout,
			completed_process.stderr,
			completed_process.returncode,
		)
		return render_result

	#============================================
	def send_artifact(self, artifact: bytes, output_format: str) -> None:
		"""Write the binary artifact returned by the local renderer.

		Args:
			artifact: SVG or PDF bytes produced by the renderer adapter.
			output_format: The selected artifact media type.
		"""
		content_types = {
			'svg': 'image/svg+xml; charset=utf-8',
			'pdf': 'application/pdf',
		}
		self.send_response(200)
		self.send_header('Content-Type', content_types[output_format])
		self.send_header('Content-Length', str(len(artifact)))
		self.send_header('Cache-Control', 'no-store')
		self.end_headers()
		self.wfile.write(artifact)

	#============================================
	def do_POST(self) -> None:
		"""Render UTF-8 CSV only when the request targets the local render route."""
		request_url = urllib.parse.urlsplit(self.path)
		if request_url.path != RENDER_PATH:
			self.send_json(404, {'error': 'Use POST /render?format=svg or POST /render?format=pdf.'})
			return
		render_options = self.get_render_options()
		if render_options is None:
			return
		output_format, page_size = render_options
		csv_bytes = self.read_csv_request()
		if csv_bytes is None:
			return
		render_result = self.render_csv(csv_bytes, output_format, page_size)
		if render_result is None:
			return
		artifact, stderr, return_code = render_result
		diagnostic = format_renderer_diagnostic(stderr)
		if return_code == 2:
			self.send_json(400, {'error': diagnostic})
			return
		if return_code != 0:
			self.send_json(500, {'error': f'Local renderer failed: {diagnostic}'})
			return
		if len(artifact) == 0:
			self.send_json(500, {'error': 'Local renderer returned an empty artifact.'})
			return
		self.send_artifact(artifact, output_format)


#============================================
def main() -> None:
	"""Start the loopback concept-map render API."""
	args = parse_args()
	app_url = f'http://127.0.0.1:{args.app_port}/'
	handler = functools.partial(
		ConceptMapRequestHandler,
		app_url=app_url,
	)
	server_address = ('127.0.0.1', args.port)
	previous_sigterm = signal.signal(signal.SIGTERM, stop_on_signal)
	preview_process = None
	try:
		with http.server.ThreadingHTTPServer(server_address, handler) as server:
			if args.start_preview:
				preview_process = start_preview(args.app_port)
				wait_for_preview(preview_process, args.app_port)
			api_url = f'http://127.0.0.1:{args.port}{RENDER_PATH}'
			print(f'Concept Map Maker render API at {api_url} (app: {app_url})', flush=True)
			server.serve_forever()
	except KeyboardInterrupt:
		print('\nStopping local Concept Map Maker server.', file=sys.stderr, flush=True)
	except (OSError, RuntimeError) as error:
		raise SystemExit(str(error)) from None
	finally:
		stop_preview(preview_process)
		signal.signal(signal.SIGTERM, previous_sigterm)


if __name__ == '__main__':
	main()
