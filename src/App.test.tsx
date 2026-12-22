import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import App from './App';
import { STORAGE_KEYS } from './utils/persisted';

const readStored = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null');

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/config') {
        return { ok: true, json: async () => ({ envKeys: { anthropic: false, google: false } }) };
      }
      return { ok: true, json: async () => ({ code: 'const A = () => null;\nrender(<A />);' }) };
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('App 상태 영속화', () => {
  it('저장된 Provider와 API 키를 복원한다', () => {
    localStorage.setItem(STORAGE_KEYS.provider, JSON.stringify('anthropic'));
    localStorage.setItem(STORAGE_KEYS.apiKey, JSON.stringify('sk-ant-saved'));

    render(<App />);

    expect(screen.getByLabelText('Provider')).toHaveValue('anthropic');
    expect(screen.getByLabelText('API Key')).toHaveValue('sk-ant-saved');
  });

  it('저장값이 없으면 기본 Provider(google)와 빈 키로 시작한다', () => {
    render(<App />);

    expect(screen.getByLabelText('Provider')).toHaveValue('google');
    expect(screen.getByLabelText('API Key')).toHaveValue('');
  });

  it('API 키를 입력하면 저장한다', () => {
    render(<App />);

    fireEvent.change(screen.getByLabelText('API Key'), { target: { value: 'AIza-typed' } });

    expect(readStored(STORAGE_KEYS.apiKey)).toBe('AIza-typed');
  });

  it('Provider를 바꾸면 선택값을 저장하고 이전 Provider의 키는 지운다', () => {
    localStorage.setItem(STORAGE_KEYS.apiKey, JSON.stringify('AIza-old'));
    render(<App />);

    fireEvent.change(screen.getByLabelText('Provider'), { target: { value: 'anthropic' } });

    expect(readStored(STORAGE_KEYS.provider)).toBe('anthropic');
    expect(readStored(STORAGE_KEYS.apiKey)).toBe('');
  });

  it('컴포넌트를 생성하면 프롬프트를 히스토리에 저장한다', async () => {
    localStorage.setItem(STORAGE_KEYS.apiKey, JSON.stringify('AIza-key'));
    render(<App />);

    fireEvent.change(screen.getByRole('textbox'), { target: { value: '로그인 폼' } });
    fireEvent.click(screen.getByRole('button', { name: '컴포넌트 생성' }));

    await waitFor(() => expect(readStored(STORAGE_KEYS.promptHistory)).toEqual(['로그인 폼']));
  });

  it('저장된 프롬프트 히스토리를 입력창 아래에 보여준다', () => {
    localStorage.setItem(STORAGE_KEYS.promptHistory, JSON.stringify(['지난번 프롬프트']));

    render(<App />);

    expect(screen.getByRole('button', { name: '지난번 프롬프트' })).toBeInTheDocument();
  });
});
