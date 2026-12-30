declare module "virtual:pglite-data" {
  const url: string | null; // null in development: PGlite finds its own copy
  export default url;
}
