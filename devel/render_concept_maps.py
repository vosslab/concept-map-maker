#!/usr/bin/env python3
"""Render a directory of concept map CSVs with one local preview and browser."""

import argparse
import csv
import json
import pathlib
import signal
import socket
import subprocess
import sys
import tempfile

import pypdf
import pypdf.errors

import serve_concept_maps


#============================================
def parse_args() -> argparse.Namespace:
	"""Collect batch paths and export choices."""
	parser = argparse.ArgumentParser(description=__doc__)
	parser.add_argument('input', type=pathlib.Path, help='Directory containing the CSV files.')
	parser.add_argument('-o', '--output', type=pathlib.Path, required=True, help='Output directory.')
	parser.add_argument('-f', '--format', choices=('pdf', 'svg', 'both'), default='pdf')
	parser.add_argument('--layout', choices=('auto', 'layered', 'center-out', 'spring'),
		default='auto', help='Compare all layouts or refine one chosen arrangement.')
	parser.add_argument('--worked-examples', action='store_true',
		help='Apply the worked-example graph rules and write a depth report.')
	return parser.parse_args()


#============================================
def render_batch(files: list[pathlib.Path], stage: pathlib.Path, args: argparse.Namespace) -> list[dict]:
	"""Reuse the local preview launcher and the same SVG exporter as the HTTP renderer."""
	with socket.socket() as listener:
		listener.bind(('127.0.0.1', 0))
		port = listener.getsockname()[1]
	root = serve_concept_maps.get_repository_root()
	mode = 'worked' if args.worked_examples else 'standard'
	command = ['node', '--import', 'tsx', 'devel/render_batch.mjs',
		f'http://127.0.0.1:{port}/?arrangement={args.layout}', str(stage), args.format, mode]
	jobs = [{'path': str(path), 'stem': path.stem} for path in files]
	log = stage / 'preview.log'
	with log.open('w') as stream:
		preview = serve_concept_maps.start_preview(port, stream.fileno())
	try:
		try:
			serve_concept_maps.wait_for_preview(preview, port)
		except RuntimeError as error:
			raise RuntimeError(f'{error}\n{log.read_text()[-2000:]}') from error
		result = subprocess.run(command, cwd=root, input=json.dumps(jobs), text=True,
			stdout=subprocess.PIPE, check=False)
		if result.returncode:
			raise RuntimeError('Rendering failed. Previous exports were left in place.')
	finally:
		serve_concept_maps.stop_preview(preview)
	return json.loads(result.stdout) if args.worked_examples else []


#============================================
def pdf_orientation(path: pathlib.Path) -> str:
	"""Verify a single Letter page with selectable text before publishing the batch."""
	with path.open('rb') as stream:
		reader = pypdf.PdfReader(stream)
		if len(reader.pages) != 1:
			raise ValueError(f'{path.name}: expected a single page')
		page = reader.pages[0]
		width, height = round(page.mediabox.width), round(page.mediabox.height)
		if sorted((width, height)) != [612, 792] or not page.extract_text().strip():
			raise ValueError(f'{path.name}: expected a US Letter PDF with selectable text')
	return 'landscape' if width > height else 'portrait'


#============================================
def publish_batch(files: list[pathlib.Path], stage: pathlib.Path, args: argparse.Namespace,
		profiles: list[dict]) -> None:
	"""Check the complete batch before replacing any previous export."""
	formats = ('pdf', 'svg') if args.format == 'both' else (args.format,)
	artifacts = []
	report_rows = []
	for index, path in enumerate(files):
		orientation = ''
		for extension in formats:
			name = path.with_suffix('.' + extension).name
			source = stage / name
			if extension == 'pdf':
				orientation = pdf_orientation(source)
			artifacts.append((source, args.output / extension / name))
		if profiles:
			profile = profiles[index]
			widths = ' '.join(map(str, profile['widths']))
			report_rows.append([path.with_suffix('.' + formats[0]).name, profile['origin'],
				profile['concepts'], profile['arrows'], orientation, widths,
				profile['single_levels'], len(profile['triangles'])])
	if profiles:
		report = stage / 'depth_report.csv'
		with report.open('w', newline='', encoding='utf-8') as stream:
			writer = csv.writer(stream)
			writer.writerow([formats[0].upper(), 'Origin', 'Concepts', 'Arrows', 'Orientation',
				'Bubbles by depth from 0', 'Single-bubble levels at end', 'Three-arrow loops'])
			writer.writerows(report_rows)
		artifacts.append((report, args.output / report.name))
	for source, target in artifacts:
		target.parent.mkdir(parents=True, exist_ok=True)
		source.replace(target)


#============================================
def main() -> None:
	"""Stage beside the output so each replacement stays on one filesystem."""
	args = parse_args()
	files = sorted(args.input.resolve().glob('*.csv'))
	if not files:
		raise SystemExit(f'No CSV files in {args.input}')
	args.output.mkdir(parents=True, exist_ok=True)
	signal.signal(signal.SIGTERM, serve_concept_maps.stop_on_signal)
	with tempfile.TemporaryDirectory(dir=args.output, prefix='.cmm-') as folder:
		stage = pathlib.Path(folder).resolve()
		profiles = render_batch(files, stage, args)
		publish_batch(files, stage, args, profiles)
	print(f'Built {len(files)} maps in {args.output}')


if __name__ == '__main__':
	try:
		main()
	except (OSError, RuntimeError, ValueError, pypdf.errors.PyPdfError) as error:
		sys.exit(str(error))
