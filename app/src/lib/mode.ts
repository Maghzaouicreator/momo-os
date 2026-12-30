/** True only in the public demo (vite --mode demo), where src/demo stands in for the server. */
export const DEMO = import.meta.env.MODE === "demo";
