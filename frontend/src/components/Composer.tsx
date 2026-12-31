import { ArrowUp, LoaderCircle, Mic, Paperclip, Square, X } from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { api } from "../api";
import { spliceSpeech } from "../lib/dictation";
import { draftOf, saveDraft } from "../lib/drafts";
import { baseName, kindFromPath } from "../lib/files";
import { filterPaths, findActiveMention, insertMention, mentionChoices } from "../lib/mentions";
import { isComposing } from "../lib/utils";
import type { Meta, UploadedFile } from "../types";
import { FileIcon } from "./icons";
import { ModelPicker } from "./ModelPicker";
import { IconButton } from "./ui/button";
import { useDictation } from "./useDictation";

export interface ComposerProps {
  /** conversation the unsent text belongs to */
  draftKey: string;
  /** id of the conversation, also before it is saved: names the folder of its files */
  chatId: string;
  titles: ReadonlyMap<string, string>;
  streaming: boolean;
  meta: Meta;
  model: string;
  effort: string;
  fileRefreshKey: number;
  autoFocus: boolean;
  onModel: (id: string) => void;
  onEffort: (effort: string) => void;
  onRefreshModels: () => Promise<void>;
  onNeedKey: () => void;
  onSend: (text: string, files: UploadedFile[]) => void;
  onStop: () => void;
  onOpenFile: (path: string) => void;
  onUpload: (files: File[]) => Promise<UploadedFile[]>;
}

export const Composer = memo(function Composer({
  dropRef,
  draftKey,
  chatId,
  titles,
  streaming,
  meta,
  model,
  effort,
  fileRefreshKey,
  autoFocus,
  onModel,
  onEffort,
  onRefreshModels,
  onNeedKey,
  onSend,
  onStop,
  onOpenFile,
  onUpload,
}: ComposerProps & { dropRef: RefObject<((files: File[]) => void) | null> }) {
  const [text, setText] = useState(() => draftOf(draftKey).text);
  const [files, setFiles] = useState(() => draftOf(draftKey).files);
  const [cursor, setCursor] = useState(0);
  const [uploading, setUploading] = useState(0);
  const [paths, setPaths] = useState<string[]>([]);
  const [pickIdx, setPickIdx] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const focus = () => inputRef.current?.focus();

  // Voice typing: what is heard goes in at the cursor, replacing the guess so far each time.
  const heardInto = useRef({ base: "", at: 0 });
  const dictation = useDictation((spoken) => {
    const next = spliceSpeech(heardInto.current.base, heardInto.current.at, spoken);
    setText(next.text);
    setCursor(next.cursor);
    requestAnimationFrame(() => inputRef.current?.setSelectionRange(next.cursor, next.cursor));
  });
  const toggleDictation = () => {
    if (dictation.listening) dictation.stop();
    else {
      heardInto.current = { base: text, at: inputRef.current?.selectionStart ?? text.length };
      dictation.start();
    }
    focus();
  };

  useEffect(() => saveDraft(draftKey, { text, files }), [draftKey, text, files]);
  useEffect(() => {
    void api
      .fileTree()
      .then((r) => setPaths(r.files))
      .catch(() => {});
  }, [fileRefreshKey]);

  const addFiles = async (picked: File[]) => {
    if (!picked.length) return;
    setUploading((n) => n + 1);
    const uploaded = await onUpload(picked);
    setFiles((prev) => [...prev, ...uploaded]);
    setUploading((n) => n - 1);
    focus();
  };
  useEffect(() => {
    dropRef.current = (picked) => void addFiles(picked);
  });

  const mention = useMemo(() => findActiveMention(text, cursor), [text, cursor]);
  const choices = useMemo(() => mentionChoices(paths, chatId, titles), [paths, chatId, titles]);
  const matches = useMemo(
    () => (mention ? filterPaths([...choices.keys()], mention.query) : []),
    [mention, choices],
  );
  const picked = matches.length ? Math.min(pickIdx, matches.length - 1) : 0;
  const insert = (label: string) => {
    if (!mention) return;
    const next = insertMention(text, mention, choices.get(label) ?? label);
    setText(next.text);
    setCursor(next.cursor);
    setPickIdx(0);
    requestAnimationFrame(() => {
      focus();
      inputRef.current?.setSelectionRange(next.cursor, next.cursor);
    });
  };

  const submit = () => {
    const value = text.trim();
    if (!value || streaming || uploading) return;
    dictation.cancel();
    setText("");
    setCursor(0);
    setFiles([]);
    onSend(value, files);
    focus();
  };

  return (
    <div className="box">
      {matches.length > 0 && (
        <div className="glass mentions" role="listbox" aria-label="파일 지정">
          {matches.map((p, i) => (
            <button
              key={p}
              type="button"
              role="option"
              aria-selected={i === picked}
              ref={i === picked ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
              onMouseDown={(e) => {
                e.preventDefault(); // keep the cursor in the input box
                insert(p);
              }}
            >
              <FileIcon kind={kindFromPath(p)} />
              <span className="clipped">{p}</span>
            </button>
          ))}
        </div>
      )}
      {(files.length > 0 || uploading > 0) && (
        <div className="chips px-1.5 pt-1.5">
          {files.map((f) => (
            <span key={f.path} className="file">
              <button
                type="button"
                className="open"
                title={f.path}
                onClick={() => onOpenFile(f.path)}
              >
                <FileIcon kind={f.kind} />
                <span className="clipped">{baseName(f.path)}</span>
              </button>
              <IconButton
                label={`${baseName(f.path)} 빼기`}
                className="drop-file !h-[34px]"
                onClick={() => {
                  setFiles((prev) => prev.filter((x) => x.path !== f.path));
                  focus();
                }}
              >
                <X />
              </IconButton>
            </span>
          ))}
          {uploading > 0 && (
            <span className="file text-soft">
              <LoaderCircle className="animate-spin" /> 올리는 중
            </span>
          )}
        </div>
      )}
      <textarea
        ref={inputRef}
        autoFocus={autoFocus}
        value={text}
        rows={1}
        aria-label="메시지"
        placeholder="무엇이든 물어보세요 (@로 파일 지정)"
        onChange={(e) => {
          dictation.cancel(); // typing takes over from the voice
          setText(e.target.value);
          setCursor(e.target.selectionStart ?? e.target.value.length);
          setPickIdx(0);
        }}
        onClick={(e) => setCursor(e.currentTarget.selectionStart ?? 0)}
        onKeyUp={(e) => {
          if (e.key !== "Escape") setCursor(e.currentTarget.selectionStart ?? 0);
        }}
        onPaste={(e) => {
          const pasted = Array.from(e.clipboardData.files);
          if (!pasted.length) return;
          e.preventDefault();
          void addFiles(pasted);
        }}
        onKeyDown={(e) => {
          if (isComposing(e)) return;
          if (matches.length > 0) {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const step = e.key === "ArrowDown" ? 1 : -1;
              setPickIdx((picked + step + matches.length) % matches.length);
              return;
            }
            if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) {
              e.preventDefault();
              insert(matches[picked]);
              return;
            }
            if (e.key === "Escape") {
              e.preventDefault();
              setCursor(-1);
              return;
            }
          }
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            submit();
          }
        }}
      />
      <div className="bar">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            void addFiles(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        <IconButton label="파일 첨부" onClick={() => fileInputRef.current?.click()}>
          <Paperclip />
        </IconButton>
        <ModelPicker
          meta={meta}
          model={model}
          effort={effort}
          onModel={onModel}
          onEffort={onEffort}
          onRefresh={onRefreshModels}
          onNeedKey={onNeedKey}
          onDone={focus}
        />
        {dictation.supported && (
          <IconButton
            label={dictation.listening ? "음성 입력 끝내기" : "음성으로 입력"}
            className="mic aria-pressed:bg-bad/10 aria-pressed:text-bad aria-pressed:hover:text-bad"
            aria-pressed={dictation.listening}
            onClick={toggleDictation}
          >
            <Mic />
          </IconButton>
        )}
        {streaming ? (
          <button
            type="button"
            className="go"
            aria-label="중지"
            title="중지"
            onClick={() => {
              onStop();
              focus();
            }}
          >
            <Square fill="currentColor" className="!size-3.5" />
          </button>
        ) : (
          <button
            type="button"
            className="go"
            aria-label="보내기"
            title="보내기"
            disabled={!text.trim() || uploading > 0}
            onClick={submit}
          >
            <ArrowUp />
          </button>
        )}
      </div>
    </div>
  );
});
