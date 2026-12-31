import { Check, ChevronRight, Copy, Pencil, RotateCcw } from "lucide-react";
import { Fragment, memo, useEffect, useMemo, useState } from "react";
import { isStaticHtml, parseSegments } from "../lib/artifacts";
import { baseName, kindFromPath, splitPath } from "../lib/files";
import { formatMetrics } from "../lib/metrics";
import { answerState, errorText, summarizeTools, toolLabel } from "../lib/turns";
import { isComposing } from "../lib/utils";
import { visualsAsText } from "../lib/visual";
import type {
  AttachmentEvent,
  FileEvent,
  FileKind,
  Message,
  MetricsEvent,
  NoticeEvent,
  ToolEvent,
} from "../types";
import { FileIcon, Node } from "./icons";
import { HtmlPreview } from "./HtmlPreview";
import { Deck, RichText } from "./RichText";
import { Button } from "./ui/button";
import { useCopy } from "./useCopy";

const LONG = 400;
const isLong = (text: string) => text.length > LONG || text.split("\n").length > 6;

/** Seconds since `since`, or since it first showed; leaving the conversation does not reset it. */
function Elapsed({ since }: { since?: number }) {
  const [start] = useState(() => since ?? Date.now());
  const [seconds, setSeconds] = useState(() => Math.round((Date.now() - start) / 1000));
  useEffect(() => {
    const id = setInterval(() => setSeconds(Math.round((Date.now() - start) / 1000)), 500);
    return () => clearInterval(id);
  }, [start]);
  return seconds > 0 ? <em>{seconds}초</em> : null;
}

function OutCard({
  kind,
  name,
  title,
  note,
  active,
  onOpen,
}: {
  kind: FileKind;
  name: string;
  title: string;
  note: string;
  active: boolean;
  onOpen: () => void;
}) {
  return (
    <button type="button" className={`out${active ? " on" : ""}`} title={title} onClick={onOpen}>
      <FileIcon kind={kind} />
      <span>
        <b>{name}</b>
        <small>{note}</small>
      </span>
      <ChevronRight aria-hidden />
    </button>
  );
}

const STEP_STATE = { running: "now", ok: "done", error: "bad", stopped: "stopped" } as const;

function Steps({
  tools,
  thinking,
  started,
}: {
  tools: ToolEvent[];
  thinking: boolean;
  /** when the answer was asked for */
  started?: number;
}) {
  // thinking starts again after each tool
  const thinkingSince = tools.length ? tools.at(-1)?.ended : started;
  return (
    <ul className="steps">
      {tools.map((t) => (
        <li key={t.id}>
          <Node state={STEP_STATE[t.status]} />
          <b>{toolLabel(t.name)}</b>
          <span title={t.summary}>{t.summary}</span>
          {t.status === "running" && <Elapsed since={t.started} />}
          {t.status === "stopped" && <em>중단됨</em>}
          {t.status === "error" && <em>실패</em>}
          {t.result && <p>{t.result}</p>}
        </li>
      ))}
      {thinking && (
        <li key={`think-${tools.length}`}>
          <Node state="now" />
          <b>생각 중</b>
          <Elapsed since={thinkingSince} />
        </li>
      )}
    </ul>
  );
}

function Answer({
  answer,
  live,
  last,
  activeArtifact,
  activePath,
  onOpenArtifact,
  onOpenFile,
  onAgain,
}: {
  answer: Message | null;
  live: boolean;
  last: boolean;
  activeArtifact: number | null;
  activePath: string | null;
  onOpenArtifact: (artifactIndex: number) => void;
  onOpenFile: (path: string) => void;
  onAgain: (() => void) | null;
}) {
  const [open, setOpen] = useState(false);
  const [copied, copy] = useCopy();
  const content = answer?.content ?? "";
  const events = useMemo(() => answer?.events ?? [], [answer?.events]);
  const segments = useMemo(() => parseSegments(content), [content]);
  const tools = events.filter((e): e is ToolEvent => e.type === "tool");
  const files = [
    ...new Map(
      events.filter((e): e is FileEvent => e.type === "file").map((f) => [f.path, f]),
    ).values(),
  ];
  const notices = events.filter((e): e is NoticeEvent => e.type === "notice");
  const metrics = events.find((e): e is MetricsEvent => e.type === "metrics");
  const state = answerState(answer, live);
  const running = tools.find((t) => t.status === "running");
  const waiting = live && !content;
  const canOpen = tools.length > 0 || !!metrics;

  const label = {
    live: running ? `${toolLabel(running.name)} 중` : "쓰는 중",
    done: summarizeTools(tools),
    stopped: answer ? "중지함" : "답변 없음",
    failed: "중간에 끊김",
  }[state];
  const node = { live: "now", done: "ok", stopped: "stopped", failed: "bad" } as const;
  const summary = (
    <>
      <Node state={node[state]} />
      {label}
    </>
  );

  return (
    <div className={`run${live ? " live" : ""}`}>
      <div className="rail" />
      {!waiting &&
        (canOpen ? (
          <button
            type="button"
            className="sum"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {summary}
            <ChevronRight aria-hidden />
          </button>
        ) : (
          <div className="sum">{summary}</div>
        ))}
      {(waiting || open) && (
        <Steps tools={tools} thinking={waiting && !running} started={answer?.started} />
      )}
      {open && metrics && <p className="muted tabular-nums">{formatMetrics(metrics)}</p>}

      <div className="doc">
        {segments.map((s, i) => {
          const writing = live && i === segments.length - 1;
          if (s.type === "text") {
            return s.text.trim() && <RichText key={i} text={s.text} live={writing} />;
          }
          if (s.type === "slides") {
            return (
              <Deck key={i} content={s.content} title={s.title} live={writing && !s.complete} />
            );
          }
          const done = s.complete || !live;
          return (
            <Fragment key={i}>
              {s.kind === "html" && done && isStaticHtml(s.content) && (
                <HtmlPreview html={s.content} title={s.filename} />
              )}
              <OutCard
                kind={s.kind}
                name={s.filename}
                title={s.filename}
                note={done ? "답변에 담긴 파일" : "작성 중…"}
                active={activeArtifact === s.index}
                onOpen={() => onOpenArtifact(s.index)}
              />
            </Fragment>
          );
        })}
        {files.map((f) => (
          <OutCard
            key={f.path}
            kind={kindFromPath(f.path)}
            name={baseName(f.path)}
            title={splitPath(f.path).path}
            note={f.action === "created" ? "새로 저장한 파일" : "수정한 파일"}
            active={activePath === f.path}
            onOpen={() => onOpenFile(f.path)}
          />
        ))}
      </div>
      {notices.map((n) => (
        <p key={n.text} className="muted mt-2">
          {n.text}
        </p>
      ))}
      {state === "failed" && (
        <div className="fail" role="alert">
          <b>{content ? "답변을 받는 중에 문제가 생겼습니다" : "답변을 받지 못했습니다"}</b>
          <p>{errorText(answer)}</p>
          {onAgain && (
            <Button size="sm" onClick={onAgain}>
              <RotateCcw />
              다시 시도
            </Button>
          )}
        </div>
      )}
      {!live && (
        <div className="acts">
          {content && (
            <button type="button" onClick={() => void copy(visualsAsText(content))}>
              {copied ? <Check /> : <Copy />}
              {copied ? "복사됨" : "복사"}
            </button>
          )}
          {last && onAgain && state !== "failed" && (
            <button type="button" onClick={onAgain}>
              <RotateCcw />
              다시 생성
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function QuestionEditor({
  text,
  note,
  onCancel,
  onSubmit,
}: {
  text: string;
  note: string;
  onCancel: () => void;
  onSubmit: (text: string) => void;
}) {
  const [value, setValue] = useState(text);
  const submit = () => value.trim() && onSubmit(value.trim());
  return (
    <div className="edit">
      <textarea
        autoFocus
        rows={1}
        aria-label="질문 수정"
        value={value}
        onFocus={(e) => e.target.setSelectionRange(value.length, value.length)}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (isComposing(e)) return;
          if (e.key === "Escape") {
            e.preventDefault();
            onCancel();
          } else if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            submit();
          }
        }}
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <small className="flex-[1_1_220px] text-[13px] leading-normal text-soft">{note}</small>
        <Button variant="ghost" onClick={onCancel}>
          취소
        </Button>
        <Button variant="main" disabled={!value.trim()} onClick={submit}>
          다시 보내기
        </Button>
      </div>
    </div>
  );
}

export const TurnView = memo(function TurnView({
  index,
  question,
  answer,
  live,
  last,
  temp,
  activeArtifact,
  activePath,
  onOpenArtifact,
  onOpenFile,
  onResend,
  onStop,
}: {
  /** position of the question in the message list */
  index: number;
  question: Message | null;
  answer: Message | null;
  live: boolean;
  last: boolean;
  temp: boolean;
  activeArtifact: number | null;
  activePath: string | null;
  onOpenArtifact: (messageIndex: number, artifactIndex: number) => void;
  onOpenFile: (path: string) => void;
  /** answer this question again, replacing everything after it */
  onResend: (index: number, text: string) => void;
  onStop: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [full, setFull] = useState(false);
  const [copied, copy] = useCopy();
  const attachments = (question?.events ?? []).filter(
    (e): e is AttachmentEvent => e.type === "attachment",
  );
  const long = !!question && isLong(question.content);

  return (
    <section className="turn">
      {question && editing && (
        <QuestionEditor
          text={question.content}
          note={
            (last || temp
              ? ""
              : "이 뒤의 대화는 새 답변으로 바뀌고, 지금 대화는 사본으로 남습니다. ") +
            "이미 저장된 파일은 그대로 있습니다."
          }
          onCancel={() => setEditing(false)}
          onSubmit={(text) => {
            setEditing(false);
            onResend(index, text);
          }}
        />
      )}
      {question && !editing && (
        <div className="ask">
          {attachments.length > 0 && (
            <div className="chips mb-2 justify-end">
              {attachments.map((a) => (
                <button
                  key={a.path}
                  type="button"
                  className="file"
                  title={splitPath(a.path).path}
                  onClick={() => onOpenFile(a.path)}
                >
                  <FileIcon kind={kindFromPath(a.path)} />
                  <span className="clipped">{baseName(a.path)}</span>
                </button>
              ))}
            </div>
          )}
          <div className={`say${long && !full ? " clip" : ""}`}>
            <p>{question.content}</p>
          </div>
          <div className="acts">
            {long && (
              <button type="button" aria-expanded={full} onClick={() => setFull((v) => !v)}>
                {full ? "접기" : "모두 보기"}
              </button>
            )}
            <button type="button" onClick={() => void copy(question.content)}>
              {copied ? <Check /> : <Copy />}
              {copied ? "복사됨" : "복사"}
            </button>
            <button
              type="button"
              onClick={() => {
                if (live) onStop();
                setEditing(true);
              }}
            >
              <Pencil />
              수정
            </button>
          </div>
        </div>
      )}
      {!editing && (
        <Answer
          answer={answer}
          live={live}
          last={last}
          activeArtifact={activeArtifact}
          activePath={activePath}
          onOpenArtifact={(a) => onOpenArtifact(question ? index + 1 : index, a)}
          onOpenFile={onOpenFile}
          onAgain={question && last ? () => onResend(index, question.content) : null}
        />
      )}
    </section>
  );
});
