// Vite asset imports (`?url` gives the file's URL in the build).
declare module '*?url' {
  const url: string;
  export default url;
}
