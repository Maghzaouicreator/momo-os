// Embeddings from Supabase's built-in gte-small model (384 dimensions, free,
// runs inside the Edge Function). gte-small reads about 512 tokens, roughly a
// two-minute check-in; longer text is truncated by the model.

// Provided by Supabase's edge runtime.
declare const Supabase: {
  ai: { Session: new (model: string) => { run(text: string, options: Record<string, boolean>): Promise<unknown> } };
};

const session = new Supabase.ai.Session("gte-small");

export async function embed(text: string): Promise<number[]> {
  const output = await session.run(text, { mean_pool: true, normalize: true });
  return output as number[];
}
