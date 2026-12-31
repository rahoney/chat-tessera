import {
  Check,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Folder,
  FolderOpen,
  LoaderCircle,
  MessageSquare,
  PanelLeft,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { memo, useEffect, useRef, useState, type DragEvent } from "react";
import { api } from "../api";
import { byDate } from "../lib/conversations";
import { contains, soundsLike } from "../lib/search";
import { isComposing, useMedia } from "../lib/utils";
import type { Conversation, Group } from "../types";
import { FileTree } from "./FileTree";
import { ChatIcon, GroupIcon } from "./icons";
import { IconButton } from "./ui/button";
import { Menu, MenuContent, MenuItem, MenuLine, MenuTrigger, SubMenu } from "./ui/menu";

export interface SidebarActions {
  onNew: (groupId: string | null) => void;
  onSelect: (id: string) => void;
  onRename: (c: Conversation, title: string) => void;
  onDelete: (c: Conversation) => void;
  onMove: (id: string, groupId: string | null) => void;
  onEditGroup: (g: Group) => void;
  /** open the "new group" window; `moving` then goes into it */
  onNewGroup: (moving?: string) => void;
  onRemoveGroup: (g: Group) => void;
  onOpenFile: (path: string) => void;
  onOpenSettings: () => void;
  onHide: () => void;
}

function ConvMenu({
  conv,
  groups,
  onRename,
  actions,
}: {
  conv: Conversation;
  groups: Group[];
  onRename: () => void;
  actions: SidebarActions;
}) {
  const narrow = useMedia("(max-width: 640px)"); // no room beside the menu: swap it in place
  const [page, setPage] = useState<"main" | "groups">("main");
  // Renaming and the group window take the focus themselves.
  const keepFocus = useRef(false);

  const groupList = (
    <>
      <div className="many">
        {groups.map((g) => (
          <MenuItem key={g.id} title={g.name} onSelect={() => actions.onMove(conv.id, g.id)}>
            <GroupIcon color={g.color} />
            <span className="clipped">{g.name}</span>
            {conv.group_id === g.id && <Check aria-label="지금 그룹" className="text-jjok" />}
          </MenuItem>
        ))}
      </div>
      {groups.length > 0 && <MenuLine />}
      <MenuItem
        onSelect={() => {
          keepFocus.current = true;
          actions.onNewGroup(conv.id);
        }}
      >
        <Plus />새 그룹 만들기
      </MenuItem>
    </>
  );
  const moveLabel = (
    <>
      <Folder />
      그룹으로 이동
    </>
  );

  return (
    <Menu onOpenChange={() => setPage("main")}>
      <MenuTrigger asChild>
        <IconButton label={`${conv.title} 메뉴`} title="메뉴">
          <Ellipsis />
        </IconButton>
      </MenuTrigger>
      <MenuContent
        className={page === "groups" ? "w-[260px]" : ""}
        onCloseAutoFocus={(e) => {
          if (keepFocus.current) e.preventDefault();
          keepFocus.current = false;
        }}
      >
        {page === "groups" ? (
          <>
            <MenuItem
              onSelect={(e) => {
                e.preventDefault();
                setPage("main");
              }}
            >
              <ChevronLeft />
              그룹으로 이동
            </MenuItem>
            <MenuLine />
            {groupList}
          </>
        ) : (
          <>
            <MenuItem
              onSelect={() => {
                keepFocus.current = true;
                onRename();
              }}
            >
              <Pencil />
              이름 바꾸기
            </MenuItem>
            {narrow ? (
              <MenuItem
                onSelect={(e) => {
                  e.preventDefault();
                  setPage("groups");
                }}
              >
                {moveLabel}
                <ChevronRight className="ml-auto !size-[15px] text-soft" />
              </MenuItem>
            ) : (
              <SubMenu label={moveLabel}>{groupList}</SubMenu>
            )}
            {conv.group_id && (
              <MenuItem onSelect={() => actions.onMove(conv.id, null)}>
                <X />
                그룹에서 빼기
              </MenuItem>
            )}
            <MenuLine />
            <MenuItem bad onSelect={() => actions.onDelete(conv)}>
              <Trash2 />
              삭제
            </MenuItem>
          </>
        )}
      </MenuContent>
    </Menu>
  );
}

function ConvRow({
  conv,
  color,
  active,
  running,
  groups,
  actions,
  onDrag,
}: {
  conv: Conversation;
  color: number | null;
  active: boolean;
  running: boolean;
  groups: Group[];
  actions: SidebarActions;
  onDrag: (id: string | null) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [dragging, setDragging] = useState(false);
  const cancelled = useRef(false);

  if (renaming) {
    return (
      <div className="conv">
        <input
          autoFocus
          defaultValue={conv.title}
          aria-label="대화 이름"
          maxLength={200}
          onFocus={(e) => e.target.select()}
          onBlur={(e) => {
            const title = e.target.value.trim();
            if (!cancelled.current && title && title !== conv.title) actions.onRename(conv, title);
            setRenaming(false);
          }}
          onKeyDown={(e) => {
            if (isComposing(e) || (e.key !== "Enter" && e.key !== "Escape")) return;
            e.preventDefault();
            cancelled.current = e.key === "Escape";
            e.currentTarget.blur();
          }}
        />
      </div>
    );
  }
  return (
    <div
      className={`conv${active ? " on" : ""}${dragging ? " dragging" : ""}`}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", conv.title);
        onDrag(conv.id);
        setDragging(true);
      }}
      onDragEnd={() => {
        onDrag(null);
        setDragging(false);
      }}
    >
      <button
        type="button"
        title={conv.title}
        aria-current={active ? "true" : undefined}
        onClick={() => actions.onSelect(conv.id)}
      >
        {running ? (
          <LoaderCircle className="animate-spin text-jjok" aria-label="답변 중" />
        ) : (
          <ChatIcon color={color} />
        )}
        <span className="clipped">{conv.title}</span>
      </button>
      <span className="tail">
        <ConvMenu
          conv={conv}
          groups={groups}
          actions={actions}
          onRename={() => {
            cancelled.current = false;
            setRenaming(true);
          }}
        />
      </span>
    </div>
  );
}

function GroupMenu({ group, actions }: { group: Group; actions: SidebarActions }) {
  return (
    <Menu>
      <MenuTrigger asChild>
        <IconButton label={`${group.name} 그룹 메뉴`} title="그룹 메뉴">
          <Ellipsis />
        </IconButton>
      </MenuTrigger>
      <MenuContent>
        <MenuItem onSelect={() => actions.onEditGroup(group)}>
          <Pencil />
          이름·지침·색 바꾸기
        </MenuItem>
        <MenuItem onSelect={() => actions.onNew(group.id)}>
          <Plus />
          여기서 새 대화
        </MenuItem>
        <MenuLine />
        <MenuItem bad onSelect={() => actions.onRemoveGroup(group)}>
          <Trash2 />
          그룹 풀기
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

interface InMessages {
  ids: ReadonlySet<string>;
  alike: ReadonlySet<string>;
}

const NONE: InMessages = { ids: new Set(), alike: new Set() };

/** Conversations with the query, or something like it, in a message; null while they are being looked up. */
function useInMessages(q: string): InMessages | null {
  const [found, setFound] = useState({ q: "", in: NONE });
  useEffect(() => {
    if (!q) return;
    let stale = false;
    const timer = setTimeout(() => {
      api
        .search(q)
        .then((r) => ({ ids: new Set(r.ids), alike: new Set(r.alike) }))
        .catch(() => NONE) // the names are still searched
        .then((found) => {
          if (!stale) setFound({ q, in: found });
        });
    }, 200);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [q]);
  if (!q) return NONE;
  return found.q === q ? found.in : null;
}

function ChatList({
  conversations,
  groups,
  activeId,
  running,
  openGroups,
  onToggleGroup,
  query,
  actions,
}: {
  conversations: Conversation[];
  groups: Group[];
  activeId: string | null;
  running: ReadonlySet<string>;
  openGroups: ReadonlySet<string>;
  onToggleGroup: (id: string) => void;
  query: string;
  actions: SidebarActions;
}) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const q = query.trim();
  const hit = (text: string) => contains(text, q);
  const inMessages = useInMessages(q);
  const dragged = conversations.find((c) => c.id === dragId);

  /** A place conversations can be dropped on; "" takes them out of their group. */
  const zone = (id: string) => ({
    onDragOver: (e: DragEvent) => {
      if (!dragged) return;
      e.preventDefault();
      setOver((dragged.group_id ?? "") === id ? null : id);
    },
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
    },
    onDrop: (e: DragEvent) => {
      if (!dragged) return;
      e.preventDefault();
      setOver(null);
      setDragId(null);
      actions.onMove(dragged.id, id || null);
    },
  });
  const row = (c: Conversation, color: number | null) => (
    <ConvRow
      key={c.id}
      conv={c}
      color={color}
      active={c.id === activeId}
      running={running.has(c.id)}
      groups={groups}
      actions={actions}
      onDrag={(id) => {
        setDragId(id);
        setOver(null);
      }}
    />
  );

  const shown = groups
    .map((g) => {
      const whole = !!q && (hit(g.name) || soundsLike(g.name, q));
      const items = conversations.filter((c) => c.group_id === g.id && (whole || hit(c.title)));
      return { g, items, visible: !q || whole || items.length > 0 };
    })
    .filter((x) => x.visible);
  const known = new Set(groups.map((g) => g.id));
  // Counted without the search, so a group never looks empty just because nothing matched.
  const filled = new Set(conversations.map((c) => c.group_id));
  const loose = conversations.filter((c) => !known.has(c.group_id ?? "") && hit(c.title));

  // Looser matches go below the exact ones, each conversation once.
  const listed = new Set([...loose, ...shown.flatMap((x) => x.items)]);
  const rest = q ? conversations.filter((c) => !listed.has(c)) : [];
  const alike = rest.filter((c) => soundsLike(c.title, q));
  const inside = rest.filter((c) => inMessages?.ids.has(c.id) && !alike.includes(c));
  const insideAlike = rest.filter((c) => inMessages?.alike.has(c.id) && !alike.includes(c));
  const more = [
    { label: "비슷한 이름", items: alike },
    { label: "대화 내용에 있음", items: inside },
    { label: "내용에 비슷한 말 있음", items: insideAlike },
  ].filter((x) => x.items.length > 0);
  const colorOf = (c: Conversation) => groups.find((g) => g.id === c.group_id)?.color ?? null;

  return (
    <div className="side-list">
      {(!q || shown.length > 0) && (
        <h3>
          그룹
          <IconButton
            label="새 그룹 만들기"
            className="!size-[30px] pointer-coarse:!size-11"
            onClick={() => actions.onNewGroup()}
          >
            <Plus />
          </IconButton>
        </h3>
      )}
      {!q && groups.length === 0 && (
        <div className="tip">관련된 대화를 묶고 공통 지침을 정할 수 있습니다.</div>
      )}
      {shown.map(({ g, items }) => {
        const open = !!q || openGroups.has(g.id);
        return (
          <section key={g.id} className={`group${over === g.id ? " into" : ""}`} {...zone(g.id)}>
            <div className="conv head">
              <button
                type="button"
                aria-expanded={open}
                title={g.name}
                onClick={() => onToggleGroup(g.id)}
              >
                <ChevronRight className="turn-arrow" aria-hidden />
                <GroupIcon color={g.color} open={open} empty={!filled.has(g.id)} />
                <span className="clipped">{g.name}</span>
              </button>
              <span className="tail">
                <IconButton
                  label={`${g.name}에서 새 대화`}
                  title="이 그룹에서 새 대화"
                  onClick={() => actions.onNew(g.id)}
                >
                  <Plus />
                </IconButton>
                <GroupMenu group={g} actions={actions} />
              </span>
            </div>
            {open && items.map((c) => row(c, g.color))}
            {open && items.length === 0 && (
              <div className="tip pl-[46px]">대화를 끌어다 놓으세요.</div>
            )}
          </section>
        );
      })}
      <section className={`loose${over === "" ? " into" : ""}`} {...zone("")}>
        {byDate(loose).map((d) => (
          <div key={d.label}>
            <h3>{d.label}</h3>
            {d.items.map((c) => row(c, null))}
          </div>
        ))}
        {more.map((x) => (
          <div key={x.label}>
            <h3>{x.label}</h3>
            {x.items.map((c) => row(c, colorOf(c)))}
          </div>
        ))}
        {loose.length === 0 && !(q && (shown.length > 0 || more.length > 0 || !inMessages)) && (
          <div className="tip pt-5">
            {q
              ? "찾는 대화가 없습니다."
              : conversations.length
                ? "그룹 없는 대화가 없습니다."
                : "첫 대화를 시작하면 여기에 쌓입니다."}
          </div>
        )}
      </section>
    </div>
  );
}

export const Sidebar = memo(function Sidebar({
  conversations,
  groups,
  activeId,
  chatId,
  titles,
  running,
  openGroups,
  onToggleGroup,
  activeFilePath,
  fileRefreshKey,
  actions,
}: {
  conversations: Conversation[];
  groups: Group[];
  activeId: string | null;
  /** like activeId, but also set before the conversation is saved */
  chatId: string;
  titles: ReadonlyMap<string, string>;
  /** conversations that are being answered right now */
  running: ReadonlySet<string>;
  openGroups: ReadonlySet<string>;
  onToggleGroup: (id: string) => void;
  activeFilePath: string | null;
  fileRefreshKey: number;
  actions: SidebarActions;
}) {
  const [files, setFiles] = useState(false);
  const [query, setQuery] = useState("");

  return (
    <nav className="side" aria-label="대화 목록">
      <div className="mb-1 flex items-center gap-1">
        <button
          type="button"
          className="side-row font-medium"
          onClick={() => {
            setFiles(false);
            actions.onNew(null);
          }}
        >
          <Plus />새 대화
        </button>
        <IconButton label="목록 접기" title="목록 접기 (Ctrl+B)" onClick={actions.onHide}>
          <PanelLeft />
        </IconButton>
      </div>
      {files ? (
        <FileTree
          key={chatId}
          chatId={chatId}
          titles={titles}
          activePath={activeFilePath}
          refreshKey={fileRefreshKey}
          onOpenFile={actions.onOpenFile}
        />
      ) : (
        <>
          <label className="side-row find">
            <Search aria-hidden />
            <input
              type="search"
              placeholder="대화 찾기"
              aria-label="대화 찾기"
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <ChatList
            conversations={conversations}
            groups={groups}
            activeId={activeId}
            running={running}
            openGroups={openGroups}
            onToggleGroup={onToggleGroup}
            query={query}
            actions={actions}
          />
        </>
      )}
      <div className="side-foot">
        <button type="button" className="side-row" onClick={() => setFiles((v) => !v)}>
          {files ? <MessageSquare /> : <FolderOpen />}
          {files ? "대화 목록" : "작업 파일"}
        </button>
        <button type="button" className="side-row" onClick={actions.onOpenSettings}>
          <SlidersHorizontal />
          설정
        </button>
      </div>
    </nav>
  );
});
