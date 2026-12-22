import { useEffect, useRef } from 'react';

interface StreamingCardProps {
  /** 지금까지 생성된 코드. 아직 응답이 없으면 빈 문자열. */
  code: string;
}

// 생성 중에는 코드 탭을 보여주며 LLM 응답을 실시간으로 이어 붙인다.
// 생성이 끝나면 이 카드가 사라지고, 미리보기 탭이 기본인 ComponentCard가 그 자리를 대신한다.
export function StreamingCard({ code }: StreamingCardProps) {
  const blockRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    const block = blockRef.current;
    if (block) block.scrollTop = block.scrollHeight;
  }, [code]);

  return (
    <div className="window component-card streaming-card">
      <div className="card-header win-title">
        <div className="card-title-group" role="status">
          <span>생성 중</span>
          <p className="card-prompt">컴포넌트를 생성하고 있습니다...</p>
        </div>
      </div>
      <div className="card-tabs">
        <button className="tab" disabled>
          미리보기
        </button>
        <button className="tab tab--active">코드</button>
      </div>
      <div className="card-content">
        <div className="code-panel">
          <pre className="code-block streaming-code" ref={blockRef}>
            <code>{code || '응답을 기다리는 중...'}</code>
            <span className="streaming-caret" aria-hidden="true" />
          </pre>
        </div>
      </div>
      <div className="loading-bar" aria-hidden="true" />
    </div>
  );
}
