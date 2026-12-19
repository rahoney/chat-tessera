import { ArrowDown, ChevronRight, MessageSquareDashed, PanelLeft, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toTurns } from "../lib/turns";
import type { Group, Message } from "../types";
import { Composer, type ComposerProps } from "./Composer";
import { ToastView } from "./Feedback";
import { GroupIcon } from "./icons";
import { TurnView } from "./TurnView";
import { Button, IconButton } from "./ui/button";

const IDEAS = [
  "일주일 장보기 목록을 CSV 파일로 만들어 줘",
  "강릉 1박 2일 일정을 차 없이 짜 줘",
  "휴대전화 번호를 찾는 파이썬 정규식을 만들어 줘",
];

export function ChatView({
  session,
  title,
  group,
  temp,
  ready,
  loading,
  messages,
  activeArtifact,
  activePath,
  onOpenArtifact,
  onResend,
  onNew,
  onTemp,
  onKeep,
  onShowSidebar,
  onEditGroup,
  onSettings,
  ...composer
}: ComposerProps & {
  /** changes whenever another conversation is shown */
  session: number;
  title: string;
  group: Group | null;
  temp: boolean;
  /** at least one model can be used */
  ready: boolean;
  loading: boolean;
  messages: Message[];
  activeArtifact: { messageIndex: number; artifactIndex: number } | null;
  activePath: string | null;
  onOpenArtifact: (messageIndex: number, artifactIndex: number) => void;
  onResend: (index: number, text: string) => void;
  onNew: () => void;
  onTemp: () => void;
  onKeep: () => void;
  onShowSidebar: () => void;
  onEditGroup: (g: Group) => void;
  onSettings: (pane: number) => void;
}) {
  const { streaming, onSend, onStop, onOpenFile } = composer;
  const turns = useMemo(() => toTurns(messages), [messages]);
  const empty = turns.length === 0 && !loading;
  const flowRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const dropRef = useRef<((files: File[]) => void) | null>(null);
  const stick = useRef(true);
  const lastTop = useRef(0);
  const [away, setAway] = useState(false);
  const [dropping, setDropping] = useState(false);

  const toEnd = () => {
    stick.current = true;
    const el = flowRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  };
  // Follow the answer as it grows, unless the reader has scrolled up.
  useEffect(() => {
    toEnd();
    const inner = innerRef.current;
    if (!inner) return;
    const observer = new ResizeObserver(() => stick.current && toEnd());
    observer.observe(inner);
    return () => observer.disconnect();
  }, [session, empty]);

  const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");

  return (
    <main
      className={`chat${empty ? " hello" : ""}${temp ? " temp" : ""}${dropping ? " dropping" : ""}`}
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as globalThis.Node | null))
          setDropping(false);
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setDropping(false);
        dropRef.current?.(Array.from(e.dataTransfer.files));
      }}
    >
      <header className="top">
        <span className="only-folded">
          <IconButton label="대화 목록 열기" onClick={onShowSidebar}>
            <PanelLeft />
          </IconButton>
        </span>
        <h1 title={title}>{title}</h1>
        {group && !temp && (
          <button
            type="button"
            className="tag"
            title={group.instructions ? "공통 지침 적용 중" : "그룹 설정"}
            onClick={() => onEditGroup(group)}
          >
            <GroupIcon color={group.color} />
            <span className="clipped">
              {group.name}
              {group.instructions && " · 지침 적용"}
            </span>
          </button>
        )}
        <span className="flex-1" />
        {empty && ready && (
          <button type="button" className="tag shrink-0" aria-pressed={temp} onClick={onTemp}>
            <MessageSquareDashed />
            임시 채팅
          </button>
        )}
        <span className="only-folded">
          <IconButton label="새 대화" onClick={onNew}>
            <Plus />
          </IconButton>
        </span>
      </header>
      {temp && (
        <div className="temp-note">
          <span>저장되지 않는 대화입니다. 나가면 되살릴 수 없고, 만든 파일만 남습니다.</span>
          {!empty && (
            <Button size="sm" className="!h-8" disabled={streaming} onClick={onKeep}>
              대화로 저장
            </Button>
          )}
        </div>
      )}

      <div
        className="flow"
        ref={flowRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          const near = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
          // Only moving up lets go: a burst of text can outrun this event while following.
          stick.current = near || (stick.current && el.scrollTop >= lastTop.current);
          lastTop.current = el.scrollTop;
          setAway(!stick.current);
        }}
      >
        <div ref={innerRef} className={`col ${empty ? "welcome" : "turns"}`}>
          {empty && ready && (
            <h2>
              {temp
                ? "기록을 남기지 않고 물어보세요"
                : group
                  ? `${group.name}에서 새 대화`
                  : "무엇을 해 볼까요?"}
            </h2>
          )}
          {empty && !ready && (
            <>
              <h2>모델을 연결하면 바로 시작할 수 있습니다</h2>
              <p>API 키를 넣거나, 이 컴퓨터에서 실행 중인 모델을 찾아 연결하세요.</p>
              <div className="mt-5 flex flex-wrap gap-2">
                <Button variant="main" onClick={() => onSettings(0)}>
                  API 키 넣기
                </Button>
                <Button onClick={() => onSettings(1)}>로컬 모델 찾기</Button>
              </div>
            </>
          )}
          {turns.map((t, i) => {
            const last = i === turns.length - 1;
            const answerIndex = t.question ? t.index + 1 : t.index;
            return (
              <TurnView
                key={`${session}-${t.index}`}
                index={t.index}
                question={t.question}
                answer={t.answer}
                live={streaming && last}
                last={last}
                temp={temp}
                activeArtifact={
                  activeArtifact?.messageIndex === answerIndex ? activeArtifact.artifactIndex : null
                }
                activePath={activePath}
                onOpenArtifact={onOpenArtifact}
                onOpenFile={onOpenFile}
                onResend={onResend}
                onStop={onStop}
              />
            );
          })}
        </div>
      </div>

      <div className="dock col">
        {away && !empty && (
          <button type="button" className="to-end" onClick={toEnd}>
            <ArrowDown />
            최신 답변
          </button>
        )}
        <Composer
          key={session}
          {...composer}
          dropRef={dropRef}
          onSend={(text, files) => {
            stick.current = true;
            onSend(text, files);
          }}
        />
        {empty && (
          <div className="ideas">
            {ready &&
              IDEAS.map((idea) => (
                <button key={idea} type="button" onClick={() => onSend(idea, [])}>
                  <ChevronRight />
                  {idea}
                </button>
              ))}
          </div>
        )}
        <ToastView />
      </div>
      <span role="status" className="sr-only">
        {streaming ? "답변을 쓰는 중입니다" : ""}
      </span>
    </main>
  );
}
