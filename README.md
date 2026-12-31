# ChatTessera

어디에나 끼워 넣는 AI 채팅 조각, 모델들을 나란히 놓고 비교합니다.


ChatGPT/Claude 스타일 채팅 앱: 스트리밍 응답, 왼쪽 대화/파일 목록, 오른쪽 파일 뷰어, 인터넷 검색, `workspace/` 파일 생성·읽기·편집, 드래그앤드롭 첨부.

- 모델: `6-luna`, `6.1-terra`, `6.1-sol` (OpenAI Responses API + 내장 `web_search` + 비전), `k-exaone 2.5` (`EXAONE_API_KEY`)
- API 추가: 설정에서 OpenAI 호환 API를 원하는 만큼 추가 (Anthropic·Gemini·xAI·DeepSeek·Mistral·Groq·OpenRouter 주소 내장, 직접 입력 가능). 이름·주소·모델은 `chat.db`, 키는 `.env`에 저장
- 로컬 LLM: OpenAI 호환 서버(Ollama·LM Studio·vLLM·llama.cpp)의 모델 목록이 모델 선택의 "로컬" 그룹에 자동으로 나타남. 기본 주소 `http://localhost:11434/v1`
- 지원 기능 자동 판별: 추가한 API와 로컬 모델은 도구 호출·effort·이미지 입력 지원 여부를 자동으로 확인 (Ollama는 서버가 알려 주는 값 사용, 그 외에는 서버가 거부한 기능을 빼고 다시 호출)
- 설정(왼쪽 아래): 키와 주소를 입력하면 재시작 없이 적용. `모두 확인`은 저장 전 값으로 각 서비스를 effort `low`로 한 번씩 실제 호출해 결과를 표시
- 응답 지표: 답변 위 요약 줄(예: `웹 검색 · 파일 저장`)을 펼치면 TTFT / 총 시간 / 입력·출력 토큰 / tok/s 표시 (서버가 usage를 주지 않으면 토큰 항목은 생략)
- 웹 검색 체인 (`web_search`): 국내 관련 → `Naver → DuckDuckGo → Brave`, 해외/기타 → `DuckDuckGo → Brave → Naver` (결과 부족/오류 시 자동 보완) + `fetch_url`
- 생각 깊이(effort): `low / medium / high / xhigh` (기본값 `low`, EXAONE은 `xhigh` → API의 `max`로 전달)
- 작업 폴더(`workspace/`): AI는 `workspace/` 안에서만 파일을 생성/읽기/편집(수정 전 `.bak` 자동 백업, 삭제 도구 없음). 드래그앤드롭/클립 첨부도 가능하며 `@파일명`으로 파일을 지정할 수 있음
- 대화별 파일: 첨부하거나 AI가 만든 파일은 `workspace/chats/<대화 ID>/`에 저장하고, 대화를 삭제하면 함께 삭제. AI에게는 그 대화의 파일만 보이며, 다른 대화의 파일은 사용자가 지정하거나 요청할 때 읽기만 가능. `workspace/`에 직접 넣은 파일은 모든 대화가 함께 쓰고 대화를 지워도 남음
- 대화 저장: `backend/chat.db` (SQLite)
- 대화 찾기: 제목·그룹 이름·대화 내용을 띄어쓰기와 기호를 무시하고 찾으며, 소리가 비슷한 한글·영어도 찾음 (`마인드맵` = `mindmap`). 대화 내용은 SQLite FTS5 색인에서 찾음 (LLM 사용 안 함)
- 대화 그룹: 이름·색·공통 지침을 정하고, 끌어다 놓거나 ⋯ 메뉴로 대화를 옮김. 그룹을 풀어도 대화는 남음
- 임시 채팅: DB에 저장하지 않으며 나가면 만든 파일까지 사라짐. 원하면 파일과 함께 대화로 저장할 수 있음
- 질문 수정·다시 생성: 그 질문부터 새 답변으로 바꾸며, 뒤에 이어진 대화가 있으면 "(수정 전)" 사본을 남김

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
