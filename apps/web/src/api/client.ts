import { apiResponseSchema, healthDataSchema } from '@deepfish/contracts';
import type { ApiResponse, HealthData } from '@deepfish/contracts';

export async function fetchHealth(): Promise<ApiResponse<HealthData>> {
  try {
    const response = await fetch('/api/health', {
      headers: { Accept: 'application/json' },
    });
    const body: unknown = await response.json();
    const parsed = apiResponseSchema(healthDataSchema).safeParse(body);

    if (!parsed.success) {
      return {
        ok: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: '健康检查返回了无法识别的数据',
        },
      };
    }

    return parsed.data;
  } catch {
    return {
      ok: false,
      error: {
        code: 'NETWORK',
        message: '连不上本机后端',
        hint: '确认 npm run dev 正在运行',
      },
    };
  }
}
