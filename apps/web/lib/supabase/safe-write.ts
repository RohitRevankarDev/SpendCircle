type WriteResult = { error: { code?: string; message: string } | null };

/** Retry a write after PostgREST identifies an unknown payload column. */
export async function safeWrite<TPayload extends Record<string, unknown>, TResult extends WriteResult>(
  queryFn: (payload: TPayload) => PromiseLike<TResult>,
  payload: TPayload,
): Promise<TResult> {
  let current = { ...payload };
  for (let attempt = 0; ; attempt += 1) {
    const result = await queryFn(current as TPayload);
    const match = result.error?.code === 'PGRST204'
      ? /Could not find the '([^']+)' column/.exec(result.error.message)
      : null;
    if (!match || attempt >= 5 || !(match[1] in current)) return result;
    const { [match[1]]: _unsupported, ...remaining } = current;
    current = remaining as TPayload;
  }
}
