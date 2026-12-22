import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import App from './App';
import { STORAGE_KEYS } from './utils/persisted';

const readStored = (key: string, storage: Storage = localStorage) =>
  JSON.parse(storage.getItem(key) ?? 'null');

const stubFetch = (generate: () => unknown) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/config') {
        return { ok: true, json: async () => ({ envKeys: { anthropic: false, google: false } }) };
      }
      return generate();
    }),
  );

const encoder = new TextEncoder();
const line = (event: unknown) => encoder.encode(JSON.stringify(event) + '\n');

const generateOk = () => ({
  ok: true,
  body: new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(line({ type: 'done', code: 'const A = () => null;\nrender(<A />);' }));
      controller.close();
    },
  }),
});

beforeEach(() => {
  stubFetch(generateOk);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('App 상태 영속화', () => {
  it('저장된 Provider와 API 키를 복원한다', () => {
    localStorage.setItem(STORAGE_KEYS.provider, JSON.stringify('anthropic'));
    sessionStorage.setItem(STORAGE_KEYS.apiKey, JSON.stringify('sk-ant-saved'));

    render(<App />);

    expect(screen.getByLabelText('Provider')).toHaveValue('anthropic');
    expect(screen.getByLabelText('API Key')).toHaveValue('sk-ant-saved');
  });

  it('저장값이 없으면 기본 Provider(google)와 빈 키로 시작한다', () => {
    render(<App />);

    expect(screen.getByLabelText('Provider')).toHaveValue('google');
    expect(screen.getByLabelText('API Key')).toHaveValue('');
  });

  it('API 키는 sessionStorage에만 저장하고 localStorage에는 남기지 않는다', () => {
    render(<App />);

    fireEvent.change(screen.getByLabelText('API Key'), { target: { value: 'AIza-typed' } });

    expect(readStored(STORAGE_KEYS.apiKey, sessionStorage)).toBe('AIza-typed');
    expect(localStorage.getItem(STORAGE_KEYS.apiKey)).toBeNull();
  });

  it('Provider를 바꾸면 선택값을 저장하고 이전 Provider의 키는 지운다', () => {
    sessionStorage.setItem(STORAGE_KEYS.apiKey, JSON.stringify('AIza-old'));
    render(<App />);

    fireEvent.change(screen.getByLabelText('Provider'), { target: { value: 'anthropic' } });

    expect(readStored(STORAGE_KEYS.provider)).toBe('anthropic');
    expect(readStored(STORAGE_KEYS.apiKey, sessionStorage)).toBe('');
  });

  it('컴포넌트 생성에 성공하면 프롬프트를 히스토리에 저장한다', async () => {
    sessionStorage.setItem(STORAGE_KEYS.apiKey, JSON.stringify('AIza-key'));
    render(<App />);

    fireEvent.change(screen.getByRole('textbox'), { target: { value: '로그인 폼' } });
    fireEvent.click(screen.getByRole('button', { name: '컴포넌트 생성' }));

    await waitFor(() => expect(readStored(STORAGE_KEYS.promptHistory)).toEqual(['로그인 폼']));
  });

  it('생성에 실패한 프롬프트는 히스토리에 저장하지 않는다', async () => {
    stubFetch(() => ({ ok: false, json: async () => ({ error: '키가 잘못되었습니다.' }) }));
    sessionStorage.setItem(STORAGE_KEYS.apiKey, JSON.stringify('bad-key'));
    render(<App />);

    fireEvent.change(screen.getByRole('textbox'), { target: { value: '실패할 프롬프트' } });
    fireEvent.click(screen.getByRole('button', { name: '컴포넌트 생성' }));

    await screen.findByText('키가 잘못되었습니다.');
    expect(localStorage.getItem(STORAGE_KEYS.promptHistory)).toBeNull();
  });

  it('저장된 프롬프트 히스토리를 입력창 아래에 보여준다', () => {
    localStorage.setItem(STORAGE_KEYS.promptHistory, JSON.stringify(['지난번 프롬프트']));

    render(<App />);

    expect(screen.getByRole('button', { name: '지난번 프롬프트' })).toBeInTheDocument();
  });

  describe('스트리밍 UX', () => {
    let controller!: ReadableStreamDefaultController<Uint8Array>;

    const startGenerating = () => {
      stubFetch(() => ({
        ok: true,
        body: new ReadableStream<Uint8Array>({ start: (c) => (controller = c) }),
      }));
      sessionStorage.setItem(STORAGE_KEYS.apiKey, JSON.stringify('AIza-key'));
      render(<App />);
      fireEvent.change(screen.getByRole('textbox'), { target: { value: '카드' } });
      fireEvent.click(screen.getByRole('button', { name: '컴포넌트 생성' }));
    };

    it('생성 중에는 생성된 컴포넌트 섹션에 코드 탭이 활성화된다', async () => {
      startGenerating();

      const codeTab = await screen.findByRole('button', { name: '코드' });

      expect(screen.getByRole('heading', { name: '생성된 컴포넌트' })).toBeInTheDocument();
      expect(codeTab).toHaveClass('tab--active');
    });

    it('LLM이 생성하는 코드를 실시간으로 보여준다', async () => {
      startGenerating();
      await screen.findByRole('button', { name: '코드' });

      controller.enqueue(line({ type: 'progress', code: 'const Live = () => null;' }));

      expect(await screen.findByText('const Live = () => null;')).toBeInTheDocument();
    });

    it('생성이 완료되면 미리보기 탭으로 전환한다', async () => {
      startGenerating();
      await screen.findByRole('button', { name: '코드' });

      controller.enqueue(line({ type: 'done', code: 'const A = () => null;\nrender(<A />);' }));
      controller.close();

      await waitFor(() =>
        expect(screen.getByRole('button', { name: '미리보기' })).toHaveClass('tab--active'),
      );
      expect(screen.getByRole('button', { name: '코드' })).not.toHaveClass('tab--active');
    });
  });

  it('브라우저 저장 공간이 부족해 목록 저장에 실패하면 경고를 보여준다', async () => {
    sessionStorage.setItem(STORAGE_KEYS.apiKey, JSON.stringify('AIza-key'));
    render(<App />);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });

    fireEvent.change(screen.getByRole('textbox'), { target: { value: '카드' } });
    fireEvent.click(screen.getByRole('button', { name: '컴포넌트 생성' }));

    expect(await screen.findByText(/저장 공간이 부족/)).toBeInTheDocument();
  });
});
