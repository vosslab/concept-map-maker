// esbuild inlines the original font bytes and accompanying licenses.
declare module "*.woff2" {
  const base64: string;
  export default base64;
}

declare module "*.ttf" {
  const base64: string;
  export default base64;
}

declare module "*.txt" {
  const content: string;
  export default content;
}
