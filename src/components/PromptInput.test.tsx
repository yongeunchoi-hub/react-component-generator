import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PromptInput } from './PromptInput';

describe('PromptInput', () => {
  it('프롬프트가 비어 있으면 생성 버튼이 비활성이다', () => {
    render(<PromptInput onGenerate={vi.fn()} isLoading={false} />);
    expect(screen.getByRole('button', { name: '컴포넌트 생성' })).toBeDisabled();
  });

  it('입력하면 버튼이 활성화되고 클릭 시 입력값으로 onGenerate가 호출된다', async () => {
    const onGenerate = vi.fn();
    const user = userEvent.setup();
    render(<PromptInput onGenerate={onGenerate} isLoading={false} />);

    await user.type(screen.getByRole('textbox'), '프로필 카드');
    const submit = screen.getByRole('button', { name: '컴포넌트 생성' });
    expect(submit).toBeEnabled();

    await user.click(submit);
    expect(onGenerate).toHaveBeenCalledWith('프로필 카드');
  });

  it('로딩 중에는 생성 버튼이 비활성이고 "생성 중..." 을 보여준다', () => {
    render(<PromptInput onGenerate={vi.fn()} isLoading={true} />);
    expect(screen.getByRole('button', { name: '생성 중...' })).toBeDisabled();
  });

  describe('최근 프롬프트', () => {
    it('히스토리가 없으면 섹션을 보여주지 않는다', () => {
      render(<PromptInput onGenerate={vi.fn()} isLoading={false} />);
      expect(screen.queryByText('최근 프롬프트')).not.toBeInTheDocument();
    });

    it('히스토리 항목을 버튼으로 보여주고, 누르면 입력창에 채운다', async () => {
      const user = userEvent.setup();
      render(
        <PromptInput onGenerate={vi.fn()} isLoading={false} history={['첫 번째', '두 번째']} />,
      );

      expect(screen.getByText('최근 프롬프트')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: '두 번째' }));

      expect(screen.getByRole('textbox')).toHaveValue('두 번째');
    });
  });

  describe('길이 제한', () => {
    const typeLength = (length: number) =>
      fireEvent.change(screen.getByRole('textbox'), { target: { value: '가'.repeat(length) } });

    it('현재 글자 수를 "N / 500" 형식으로 보여준다', () => {
      render(<PromptInput onGenerate={vi.fn()} isLoading={false} />);
      expect(screen.getByText('0 / 500')).toBeInTheDocument();

      typeLength(3);
      expect(screen.getByText('3 / 500')).toBeInTheDocument();
    });

    it('500자까지는 오류 없이 생성할 수 있다', () => {
      render(<PromptInput onGenerate={vi.fn()} isLoading={false} />);
      typeLength(500);

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: '컴포넌트 생성' })).toBeEnabled();
    });

    it('500자를 넘으면 오류 메시지를 보여주고 생성 버튼을 비활성화한다', () => {
      render(<PromptInput onGenerate={vi.fn()} isLoading={false} />);
      typeLength(501);

      expect(screen.getByRole('alert')).toHaveTextContent('500자까지');
      expect(screen.getByRole('button', { name: '컴포넌트 생성' })).toBeDisabled();
    });

    it('500자를 넘으면 Ctrl+Enter로도 생성되지 않는다', () => {
      const onGenerate = vi.fn();
      render(<PromptInput onGenerate={onGenerate} isLoading={false} />);
      typeLength(501);

      fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter', ctrlKey: true });
      expect(onGenerate).not.toHaveBeenCalled();
    });

    it('예시 프롬프트는 모두 500자 이내다', async () => {
      const user = userEvent.setup();
      const { container } = render(<PromptInput onGenerate={vi.fn()} isLoading={false} />);

      const chips = container.querySelectorAll<HTMLButtonElement>('.example-chip');
      expect(chips.length).toBeGreaterThan(0);

      for (const chip of chips) {
        await user.click(chip);
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      }
    });
  });
});
