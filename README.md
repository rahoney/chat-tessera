# Chat Artifacts

ChatGPT/Claude 스타일 채팅 앱: 스트리밍 응답, 왼쪽 대화/파일 목록, 오른쪽 파일 뷰어, 인터넷 검색, `workspace/` 파일 생성·읽기·편집, 드래그앤드롭 첨부.

- 모델: `6-luna`, `6.1-terra`, `6.1-sol` (OpenAI Responses API + 내장 `web_search` + 비전), `k-exaone 2.5` (`EXAONE_API_KEY`)
- 웹 검색 체인 (`web_search`): 국내 관련 → `Naver → DuckDuckGo → Brave`, 해외/기타 → `DuckDuckGo → Brave → Naver` (결과 부족/오류 시 자동 보완) + `fetch_url`
- Effort: `low / medium / high / xhigh` (EXAONE은 `xhigh` → API의 `max`로 전달)
- 작업 폴더(`workspace/`): AI는 `workspace/` 안에서만 파일을 생성/읽기/편집(수정 전 `.bak` 자동 백업, 삭제 도구 없음). 드래그앤드롭/클립 첨부 파일도 `workspace/`에 저장되며 `@파일명`으로 경로를 지정할 수 있음
- 대화 저장: `backend/chat.db` (SQLite)

## 실행

```bash
# 1) 백엔드 (최초 1회: cd backend && uv venv .venv && uv pip install --python .venv/bin/python -r requirements.txt)
cd backend && .venv/bin/uvicorn main:app --host 127.0.0.1 --port 8000

# 2-a) 개발 모드 (http://localhost:5173)
cd frontend && npm install && npm run dev

# 2-b) 단일 서버 모드: npm run build 후 http://127.0.0.1:8000 접속
```

## 검증

```bash
cd backend && .venv/bin/ruff check . && .venv/bin/mypy . --exclude .venv && .venv/bin/bandit -q -r . -x ./.venv,./tests && .venv/bin/pytest -q
cd frontend && npm run lint && npm run typecheck && npm run format:check && npm test
```
