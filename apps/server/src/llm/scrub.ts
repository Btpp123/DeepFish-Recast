/**
 * 出站错误、日志、上游回显统一过一遍。
 * 即使上游把 Authorization 头原样回显，也不能让它进入响应或日志。
 */
export function scrubSecrets(input: string): string {
  const key = process.env.DEEPSEEK_API_KEY?.trim();
  let output = input;

  if (key) output = output.split(key).join('***');
  return output.replace(/sk-[A-Za-z0-9_-]{8,}/g, 'sk-***');
}
