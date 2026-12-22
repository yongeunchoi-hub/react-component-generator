import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useComponentGenerator } from './useComponentGenerator';
import { STORAGE_KEYS, MAX_COMPONENTS } from '../utils/persisted';

const saved = {
  id: 'saved-1',
  prompt: '저장된 카드',
  code: 'render(<A />);',
  createdAt: '2026-01-02T03:04:05.000Z',
};

const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEYS.components) ?? 'null');

const encoder = new TextEncoder();

// 서버의 NDJSON 스트림 응답을 흉내 낸다.
const streamResponse = (events: unknown[]) => ({
  ok: true,
  body: new ReadableStream<Uint8Array>({
    start(controller) {
      for (const event of events) controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
      controller.close();
    },
  }),
});

const stubFetchOk = () =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => streamResponse([{ type: 'done', code: 'render(<B />);' }])),
  );

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('useComponentGenerator 생성 결과', () => {
  it('생성에 성공하면 true를 돌려준다', async () => {
    stubFetchOk();
    const { result } = renderHook(() => useComponentGenerator());

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.generate('카드', undefined, 'google');
    });

    expect(ok).toBe(true);
  });

  it('생성에 실패하면 false를 돌려주고 오류를 기록한다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, json: async () => ({ error: '키가 잘못되었습니다.' }) })),
    );
    const { result } = renderHook(() => useComponentGenerator());

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.generate('카드', 'bad', 'google');
    });

    expect(ok).toBe(false);
    expect(result.current.error).toBe('키가 잘못되었습니다.');
  });
});

describe('useComponentGenerator 스트리밍', () => {
  it('스트리밍 엔드포인트로 요청한다', async () => {
    stubFetchOk();
    const { result } = renderHook(() => useComponentGenerator());

    await act(() => result.current.generate('카드', undefined, 'google'));

    expect(vi.mocked(fetch).mock.calls[0][0]).toBe('/api/generate-stream');
  });

  it('생성 중에는 진행 중인 코드를 streamingCode로 노출한다', async () => {
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        body: new ReadableStream<Uint8Array>({ start: (c) => (controller = c) }),
      })),
    );
    const { result } = renderHook(() => useComponentGenerator());

    let pending!: Promise<boolean>;
    act(() => {
      pending = result.current.generate('카드', undefined, 'google');
    });
    await act(async () => {
      controller.enqueue(encoder.encode(JSON.stringify({ type: 'progress', code: 'const A' }) + '\n'));
    });

    await vi.waitFor(() => expect(result.current.streamingCode).toBe('const A'));

    await act(async () => {
      controller.enqueue(encoder.encode(JSON.stringify({ type: 'done', code: 'render(<A />);' }) + '\n'));
      controller.close();
      await pending;
    });
  });

  it('생성이 끝나면 streamingCode를 비운다', async () => {
    stubFetchOk();
    const { result } = renderHook(() => useComponentGenerator());

    await act(() => result.current.generate('카드', undefined, 'google'));

    expect(result.current.streamingCode).toBe('');
  });

  it('스트림 도중 error 이벤트가 오면 false를 돌려주고 오류를 기록한다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        streamResponse([
          { type: 'progress', code: 'const A' },
          { type: 'error', error: '생성 중 문제가 생겼습니다.' },
        ]),
      ),
    );
    const { result } = renderHook(() => useComponentGenerator());

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.generate('카드', undefined, 'google');
    });

    expect(ok).toBe(false);
    expect(result.current.error).toBe('생성 중 문제가 생겼습니다.');
    expect(result.current.components).toHaveLength(0);
  });

  it('done 이벤트 없이 스트림이 끝나면 실패로 처리한다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => streamResponse([{ type: 'progress', code: 'const A' }])));
    const { result } = renderHook(() => useComponentGenerator());

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.generate('카드', undefined, 'google');
    });

    expect(ok).toBe(false);
    expect(result.current.components).toHaveLength(0);
    expect(result.current.error).toBe('응답이 끝나기 전에 연결이 끊겼습니다. 다시 시도해주세요.');
  });

  it('마지막 done 이벤트가 개행 없이 끝나도 성공으로 처리한다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode(JSON.stringify({ type: 'done', code: 'render(<B />);' })));
            controller.close();
          },
        }),
      })),
    );
    const { result } = renderHook(() => useComponentGenerator());

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.generate('카드', undefined, 'google');
    });

    expect(ok).toBe(true);
    expect(result.current.components[0].code).toBe('render(<B />);');
  });

  it('스트림 도중 error 이벤트가 오면 응답 읽기를 취소한다', async () => {
    const cancel = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode(JSON.stringify({ type: 'error', error: '실패' }) + '\n'));
          },
          cancel,
        }),
      })),
    );
    const { result } = renderHook(() => useComponentGenerator());

    await act(() => result.current.generate('카드', undefined, 'google'));

    expect(cancel).toHaveBeenCalled();
  });

  it('요청에 AbortSignal을 전달한다', async () => {
    stubFetchOk();
    const { result } = renderHook(() => useComponentGenerator());

    await act(() => result.current.generate('카드', undefined, 'google'));

    const init = vi.mocked(fetch).mock.calls[0][1] as RequestInit;
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
});

describe('useComponentGenerator 중복 호출과 취소', () => {
  // abort 신호를 따르는 fetch 목. 스트림은 테스트가 직접 닫을 때까지 열려 있다.
  const stubPendingFetch = () => {
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        const body = new ReadableStream<Uint8Array>({ start: (c) => (controller = c) });
        init.signal?.addEventListener('abort', () => {
          try {
            controller.error(new DOMException('Aborted', 'AbortError'));
          } catch {
            // 이미 닫힌 스트림
          }
        });
        return { ok: true, body };
      }),
    );
    return {
      finish: (code: string) => {
        controller.enqueue(encoder.encode(JSON.stringify({ type: 'done', code }) + '\n'));
        controller.close();
      },
    };
  };

  it('생성 중에 다시 호출하면 두 번째 호출은 요청 없이 false를 돌려준다', async () => {
    const stream = stubPendingFetch();
    const { result } = renderHook(() => useComponentGenerator());

    let first!: Promise<boolean>;
    act(() => {
      first = result.current.generate('첫 번째', undefined, 'google');
    });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));

    let second: boolean | undefined;
    await act(async () => {
      second = await result.current.generate('두 번째', undefined, 'google');
    });

    expect(second).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);

    await act(async () => {
      stream.finish('render(<A />);');
      await first;
    });
  });

  it('중복 호출이 첫 번째 요청의 로딩 상태를 끄지 않는다', async () => {
    const stream = stubPendingFetch();
    const { result } = renderHook(() => useComponentGenerator());

    let first!: Promise<boolean>;
    act(() => {
      first = result.current.generate('첫 번째', undefined, 'google');
    });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    await act(() => result.current.generate('두 번째', undefined, 'google'));

    expect(result.current.isLoading).toBe(true);

    await act(async () => {
      stream.finish('render(<A />);');
      await first;
    });

    expect(result.current.components).toHaveLength(1);
    expect(result.current.components[0].prompt).toBe('첫 번째');
    expect(result.current.isLoading).toBe(false);
  });

  it('완료된 뒤에는 다시 생성할 수 있다', async () => {
    stubFetchOk();
    const { result } = renderHook(() => useComponentGenerator());

    await act(() => result.current.generate('첫 번째', undefined, 'google'));
    stubFetchOk();
    let again: boolean | undefined;
    await act(async () => {
      again = await result.current.generate('두 번째', undefined, 'google');
    });

    expect(again).toBe(true);
    expect(result.current.components).toHaveLength(2);
  });

  it('생성 중에 언마운트하면 진행 중인 요청을 abort한다', async () => {
    stubPendingFetch();
    const { result, unmount } = renderHook(() => useComponentGenerator());

    act(() => {
      void result.current.generate('카드', undefined, 'google');
    });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    const init = vi.mocked(fetch).mock.calls[0][1] as RequestInit;

    unmount();

    expect(init.signal?.aborted).toBe(true);
  });
});

describe('useComponentGenerator 보관 한도와 저장 실패', () => {
  it(`목록은 최대 ${MAX_COMPONENTS}개까지만 보관하고 오래된 것부터 버린다`, async () => {
    const existing = Array.from({ length: MAX_COMPONENTS }, (_, i) => ({
      ...saved,
      id: `old-${i}`,
      prompt: `old-${i}`,
    }));
    localStorage.setItem(STORAGE_KEYS.components, JSON.stringify(existing));
    stubFetchOk();
    const { result } = renderHook(() => useComponentGenerator());

    await act(() => result.current.generate('새 컴포넌트', undefined, 'google'));

    expect(result.current.components).toHaveLength(MAX_COMPONENTS);
    expect(result.current.components[0].prompt).toBe('새 컴포넌트');
    expect(result.current.components.map((c) => c.id)).not.toContain(`old-${MAX_COMPONENTS - 1}`);
  });

  it('저장에 성공하는 동안 persistFailed는 false다', async () => {
    stubFetchOk();
    const { result } = renderHook(() => useComponentGenerator());

    await act(() => result.current.generate('카드', undefined, 'google'));

    expect(result.current.persistFailed).toBe(false);
  });

  it('저장 공간이 부족해 저장에 실패하면 persistFailed가 true가 된다', async () => {
    stubFetchOk();
    const { result } = renderHook(() => useComponentGenerator());
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });

    await act(() => result.current.generate('카드', undefined, 'google'));

    expect(result.current.persistFailed).toBe(true);
  });
});

describe('useComponentGenerator 영속화', () => {
  it('저장된 컴포넌트 목록을 불러온다', () => {
    localStorage.setItem(STORAGE_KEYS.components, JSON.stringify([saved]));

    const { result } = renderHook(() => useComponentGenerator());

    expect(result.current.components).toHaveLength(1);
    expect(result.current.components[0].prompt).toBe('저장된 카드');
    expect(result.current.components[0].createdAt).toBeInstanceOf(Date);
  });

  it('컴포넌트를 생성하면 목록을 저장한다', async () => {
    stubFetchOk();
    const { result } = renderHook(() => useComponentGenerator());

    await act(() => result.current.generate('새 컴포넌트', undefined, 'google'));

    expect(stored()).toHaveLength(1);
    expect(stored()[0]).toMatchObject({ prompt: '새 컴포넌트', code: 'render(<B />);' });
  });

  it('컴포넌트를 삭제하면 저장된 목록에서도 빠진다', () => {
    localStorage.setItem(STORAGE_KEYS.components, JSON.stringify([saved]));
    const { result } = renderHook(() => useComponentGenerator());

    act(() => result.current.removeComponent('saved-1'));

    expect(stored()).toEqual([]);
  });

  it('전체 삭제하면 저장된 목록도 비운다', () => {
    localStorage.setItem(STORAGE_KEYS.components, JSON.stringify([saved]));
    const { result } = renderHook(() => useComponentGenerator());

    act(() => result.current.clearAll());

    expect(stored()).toEqual([]);
  });
});
