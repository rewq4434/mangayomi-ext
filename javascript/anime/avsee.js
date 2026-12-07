// AVsee (04.avsee.is) - 성인 영상 (그누보드/아미나 기반)
// 사이트 전체가 Cloudflare 보안 확인을 거치므로 hasCloudflare: true
// (앱이 웹뷰로 확인을 한 번 통과한 뒤 그 쿠키로 접속합니다).
// 목록은 /{게시판}?page=N, 게시판 안 검색은 /{게시판}?sfl=wr_subject||wr_content&stx=..., 전체 검색은 /bbs/search.php
const mangayomiSources = [
  {
    id: 735190428,
    name: "AVsee",
    lang: "ko",
    baseUrl: "https://04.avsee.is",
    apiUrl: "",
    iconUrl: "https://raw.githubusercontent.com/rewq4434/mangayomi-ext/main/icon/avsee.png",
    typeSource: "single",
    itemType: 1,
    isManga: false,
    isNsfw: true,
    hasCloudflare: true,
    version: "0.3.1",
    dateFormat: "",
    dateFormatLocale: "",
    pkgPath: "javascript/anime/avsee.js",
  },
];


const AVS_UA =
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36";

// 영상 게시판 (메뉴 기준)
const AVS_BOARDS = [
  ["javm", "일본 모자이크파괴"],
  ["javc", "일본 유모"],
  ["javu", "일본 노모"],
  ["javleak", "일본 유출"],
  ["caption", "일본 자막"],
  ["javmgs", "일본 MGStage"],
  ["javfc2", "일본 FC2"],
  ["korea", "국내 영상"],
  ["western", "서양"],
];
const AVS_SORTS = [
  ["", "최신순"],
  ["wr_hit", "조회수순"],
  ["wr_good", "추천순"],
  ["wr_comment", "댓글순"],
];
// 전체 검색(/bbs/search.php)의 정렬 값
const AVS_SEARCH_SORT = { "": "newest", wr_hit: "hit", wr_good: "good", wr_comment: "comment" };

class DefaultExtension extends MProvider {
  get supportsLatest() {
    return true;
  }

  get prefs() {
    return new SharedPreferences();
  }

  get baseUrl() {
    const pref = String(this.prefs.get("base_url") || "").trim().replace(/\/+$/, "");
    return /^https?:\/\/[^\s/]+$/i.test(pref) ? pref : this.source.baseUrl;
  }

  // 인기·최신 탭에 쓸 게시판 (설정에서 변경)
  get defaultBoard() {
    const v = String(this.prefs.get("default_board") || "").trim();
    return AVS_BOARDS.some(([k]) => k === v) ? v : "javm";
  }

  // 페이지를 웹뷰로 읽을지 (기본 켬). Cloudflare가 앱 요청을 막아서, 앱의 웹뷰로 페이지를 열어 읽습니다.
  get useWebview() {
    const v = this.prefs.get("use_webview");
    return v === undefined || v === null || v === "" ? true : v === true || v === "true";
  }

  get client() {
    return this._client || (this._client = new Client({ timeout: 25, connectTimeout: 10 }));
  }

  // 표지·썸네일 이미지 요청에 쓰입니다. (Glitch는 Cloudflare 통과 쿠키가 있으면 웹뷰 User-Agent로 바꿔 보냅니다)
  getHeaders(url) {
    return { "User-Agent": AVS_UA, Referer: this.baseUrl + "/" };
  }

  getSourcePreferences() {
    return [
      {
        key: "base_url",
        editTextPreference: {
          title: "사이트 주소",
          summary: "도메인 숫자가 바뀌면(04 → 05 …) 새 주소를 입력하세요. 비우면 기본 주소를 사용합니다.",
          value: "",
          dialogTitle: "사이트 주소",
          dialogMessage: "예: https://04.avsee.is",
        },
      },
      {
        key: "login_id",
        editTextPreference: {
          title: "로그인 아이디",
          summary: "검색 등 로그인이 필요한 기능에 씁니다. 이 기기 안에만 저장됩니다.",
          value: "",
          dialogTitle: "로그인 아이디",
          dialogMessage: "AVsee 아이디",
        },
      },
      {
        key: "login_password",
        editTextPreference: {
          title: "로그인 비밀번호",
          summary: "이 기기 안에만 저장되며 사이트 로그인에만 쓰입니다.",
          value: "",
          dialogTitle: "로그인 비밀번호",
          dialogMessage: "AVsee 비밀번호",
        },
      },
      {
        key: "use_webview",
        switchPreferenceCompat: {
          title: "웹뷰로 불러오기",
          summary: "켜면 페이지를 앱의 웹뷰로 열어 읽습니다(Cloudflare 통과). 끄면 일반 요청을 먼저 시도합니다.",
          value: true,
        },
      },
      {
        key: "default_board",
        listPreference: {
          title: "인기·최신 탭 게시판",
          summary: "인기(조회수순)·최신(최신순) 탭에 보여줄 게시판",
          valueIndex: 0,
          entries: AVS_BOARDS.map(([, name]) => name),
          entryValues: AVS_BOARDS.map(([key]) => key),
        },
      },
    ];
  }

  // 모든 페이지 요청은 여기로 모읍니다.
  // 아이디가 설정돼 있으면 기본으로 자동 로그인합니다: 받은 페이지가 로그아웃 상태면 로그인 후 다시 불러옵니다.
  // 로그인이 꼭 필요한 페이지인데 아이디가 없으면 안내합니다.
  async request(url) {
    let html = await this.fetchHtml(url);
    if (this.hasLogin && this.isLoggedOut(html) && !this.recentlyTriedLogin()) {
      try {
        await this.login();
        html = await this.fetchHtml(url);
      } catch (e) {
        // 자동 로그인이 실패해도 비회원으로 볼 수 있는 페이지는 그대로 보여줍니다.
        if (this.needsLogin(html)) throw e;
      }
    }
    if (this.needsLogin(html)) {
      if (!this.hasLogin) throw new Error("로그인이 필요합니다. 확장 설정에 아이디·비밀번호를 넣거나, 웹뷰에서 로그인한 뒤 다시 시도해 주세요.");
      await this.login();
      html = await this.fetchHtml(url);
      if (this.needsLogin(html)) throw new Error("로그인 후에도 볼 수 없는 페이지입니다. 웹뷰에서 직접 확인해 주세요.");
    }
    return html;
  }

  async fetchHtml(url) {
    if (this.useWebview) return this.webviewHtml(url);
    try {
      return await this.clientHtml(url);
    } catch (e) {
      if (/Cloudflare|HTTP 403|HTTP 503/i.test(String(e && e.message))) return this.webviewHtml(url);
      throw e;
    }
  }

  get loginId() {
    return String(this.prefs.get("login_id") || "").trim();
  }

  get loginPassword() {
    return String(this.prefs.get("login_password") || "");
  }

  get hasLogin() {
    return !!(this.loginId && this.loginPassword);
  }

  // 사이드바에 로그인 링크만 있고 로그아웃 링크가 없으면 로그아웃 상태입니다.
  isLoggedOut(html) {
    const h = String(html || "");
    return !/logout\.php/.test(h) && /\/bbs\/login\.php/.test(h);
  }

  // 자동 로그인을 너무 자주 시도하지 않도록 10분에 한 번만 (실패했을 때 매 페이지마다 반복하지 않게).
  recentlyTriedLogin() {
    return !!(this._loginAt && Date.now() - this._loginAt < 10 * 60 * 1000);
  }

  // 그누보드가 비회원에게 보내는 안내(경고창 후 뒤로가기/로그인 페이지로 이동)인지 확인합니다.
  needsLogin(html) {
    const h = String(html || "");
    if (/logout\.php/.test(h)) return false; // 이미 로그인됨
    return (
      /<script[^>]*>\s*alert\([^)]*(로그인|회원만|회원 전용|권한이 없)/.test(h) ||
      /location\.(?:replace|href)\s*[=(]\s*["'][^"']*\/bbs\/login\.php/.test(h) ||
      (/<form[^>]+name=["']?flogin/i.test(h) && !/class="(?:list-item|view-wrap|search-result)/.test(h))
    );
  }

  // 웹뷰에서 로그인 페이지(/bbs/login.php)를 열어 사이트의 로그인 절차를 그대로 밟습니다.
  // - 아이디·비밀번호를 넣고 "자동로그인"(최대 14일 유지)을 체크
  // - 로그인 폼의 Cloudflare 캡차(Turnstile)는 우회하지 않고, 웹뷰에서 스스로 통과될 때까지 기다림
  // - 로그인 버튼을 눌러 제출(사이트 보안 스크립트 포함). 이동한 페이지에서 다시 실행되면 결과를 알림
  // 웹뷰 쿠키는 앱 전체에서 공유되므로 이후 웹뷰로 여는 페이지는 로그인 상태가 됩니다.
  async login() {
    this._loginAt = Date.now();
    const id = JSON.stringify(this.loginId);
    const pw = JSON.stringify(this.loginPassword);
    const script = `(function () {
      var send = function (v) { try { window.flutter_inappwebview.callHandler("setResponse", v); } catch (e) {} };
      if (document.querySelector('a[href*="logout.php"]')) return send("OK");
      var form = document.forms.flogin || (document.querySelector('input[name="mb_id"]') || {}).form;
      if (!form) {
        var t = document.body ? document.body.innerText : "";
        return send(/로그인|아이디|비밀번호/.test(t) ? "FAIL:" + t.slice(0, 120) : "NOFORM");
      }
      if (window.__avsLoginSent) return;
      form.querySelector('input[name="mb_id"]').value = ${id};
      form.querySelector('input[name="mb_password"]').value = ${pw};
      var auto = form.querySelector('input[name="auto_login"]');
      if (auto) auto.checked = true;
      var tries = 0;
      var timer = setInterval(function () {
        tries++;
        var cap = form.querySelector('input[name="cf-turnstile-response"]');
        var needCap = !!form.querySelector(".cf-turnstile");
        if (!needCap || (cap && cap.value)) {
          clearInterval(timer);
          window.__avsLoginSent = true;
          var btn = form.querySelector('button[type="submit"], input[type="submit"]');
          if (form.requestSubmit) form.requestSubmit(btn || undefined); else if (btn) btn.click(); else form.submit();
          // 제출 후 이 페이지가 바뀌지 않으면(경고창 등) 잠시 뒤 상태를 알림
          setTimeout(function () { send(document.querySelector('a[href*="logout.php"]') ? "OK" : "SUBMITTED"); }, 8000);
        } else if (tries > 50) {
          clearInterval(timer);
          send("CAPTCHA");
        }
      }, 500);
    })();`;
    let res = "";
    try {
      res = String((await evaluateJavascriptViaWebview(this.baseUrl + "/bbs/login.php", {}, [script], 45)) || "");
    } catch (e) {
      throw new Error("웹뷰로 로그인하지 못했습니다. 웹뷰에서 직접 로그인해 주세요.");
    }
    if (res === "OK") return;
    if (res === "CAPTCHA")
      throw new Error("로그인 캡차가 자동으로 통과되지 않았습니다. 웹뷰에서 직접 로그인해 주세요(자동로그인 체크 시 최대 14일 유지).");
    if (res === "NOFORM") throw new Error("로그인 화면을 찾지 못했습니다. 웹뷰에서 직접 로그인해 주세요.");
    if (res.startsWith("FAIL:")) throw new Error("로그인에 실패했습니다: " + res.slice(5).trim());
    // 제출 후 결과를 못 받았거나("" / SUBMITTED) → 첫 화면으로 로그인 여부를 확인합니다.
    const home = await this.fetchHtml(this.baseUrl + "/");
    if (/logout\.php/.test(home)) return;
    throw new Error("로그인에 실패했습니다. 아이디·비밀번호를 확인하거나 웹뷰에서 직접 로그인해 주세요.");
  }

  async clientHtml(url) {
    let last = null;
    for (let i = 0; i < 2; i++) {
      try {
        const res = await this.client.get(url, this.getHeaders());
        const body = String(res.body || "");
        // 정상 페이지에도 Cloudflare 스크립트가 들어 있으므로 확인 화면 표시로만 판단합니다.
        if (/<title>\s*(Just a moment|Attention Required)|id="challenge-(?:running|form|error-text)"/i.test(body))
          throw new Error("Cloudflare 확인이 필요합니다.");
        if (res.statusCode >= 200 && res.statusCode < 300) return body;
        last = new Error(`사이트 요청에 실패했습니다 (HTTP ${res.statusCode}).`);
        if (![408, 429, 500, 502, 503, 504].includes(res.statusCode)) break;
      } catch (e) {
        last = e;
        if (/Cloudflare/.test(e.message)) break;
      }
    }
    throw last;
  }

  // 앱의 웹뷰로 페이지를 열고, Cloudflare 확인 화면이 끝나 실제 내용이 나타나면 HTML 전체를 돌려받습니다.
  async webviewHtml(url) {
    const script = `(function () {
      var tries = 0;
      var timer = setInterval(function () {
        tries++;
        var challenged = /just a moment|attention required/i.test(document.title) ||
          document.querySelector("#challenge-running, #challenge-form, #challenge-error-text, .cf-turnstile, #cf-chl-widget");
        var ready = document.querySelector(".list-item, .view-wrap, .search-result, .search-results, .pagination, .discover-summary");
        var done = function (v) { clearInterval(timer); window.flutter_inappwebview.callHandler("setResponse", v); };
        if (!challenged && ready) return done(document.documentElement.outerHTML);
        if (!challenged && tries > 20 && document.readyState === "complete") return done(document.documentElement.outerHTML);
        if (tries > 90) return done(challenged ? "__AVS_CHALLENGE__" : document.documentElement.outerHTML);
      }, 500);
    })();`;
    let html = "";
    try {
      // 헤더는 비워 둡니다: 웹뷰가 자기 User-Agent와 Cloudflare 쿠키를 그대로 쓰도록.
      html = String((await evaluateJavascriptViaWebview(url, {}, [script], 55)) || "");
    } catch (e) {
      throw new Error("웹뷰로 페이지를 열지 못했습니다. 웹뷰에서 사이트를 한 번 연 뒤 다시 시도해 주세요.");
    }
    if (html === "__AVS_CHALLENGE__")
      throw new Error("Cloudflare 확인을 통과하지 못했습니다. 웹뷰에서 사이트를 열어 확인을 마친 뒤 다시 시도해 주세요.");
    if (!html.trim()) throw new Error("페이지를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
    return html;
  }

  path(url) {
    return String(url || "")
      .trim()
      .replace(/&amp;/g, "&")
      .replace(/^https?:\/\/[^/]+/i, "")
      .split("#")[0];
  }

  // "/javm/332806?page=1" → "/javm/332806"
  postPath(url) {
    const m = /^\/([a-z0-9_]+)\/(\d+)/i.exec(this.path(url));
    return m ? `/${m[1]}/${m[2]}` : "";
  }

  image(src) {
    const s = String(src || "").trim();
    if (!s || s.startsWith("data:") || s.startsWith("./")) return "";
    if (s.startsWith("//")) return "https:" + s;
    if (s.startsWith("/")) return this.baseUrl + s;
    return s;
  }

  text(el) {
    return el ? String(el.text || "").replace(/\s+/g, " ").trim() : "";
  }

  maxPage(doc, current) {
    let max = current;
    for (const a of doc.select(".pagination a, a.pg_page")) {
      const m = /[?&]page=(\d+)/.exec(String(a.attr("href")).replace(/&amp;/g, "&"));
      if (m) max = Math.max(max, Number(m[1]));
    }
    return max;
  }

  // ---------- 목록 ----------

  parseBoardList(html, page) {
    const doc = new Document(html);
    const seen = new Set();
    const list = [];
    for (const item of doc.select(".list-item")) {
      const a = item.selectFirst(".img-item a[href]") || item.selectFirst("h2 a[href]");
      if (!a) continue;
      const link = this.postPath(a.attr("href"));
      if (!link || seen.has(link)) continue;
      seen.add(link);
      const img = item.selectFirst(".img-item img");
      list.push({
        name: this.text(item.selectFirst("h2 a")) || this.text(item.selectFirst("h2")),
        link,
        imageUrl: this.image(img ? img.attr("data-src") || img.attr("src") : ""),
      });
    }
    return { list, hasNextPage: list.length > 0 && this.maxPage(doc, page) > page };
  }

  // 사이트 한 페이지는 9개뿐이라, 앱 한 페이지에 사이트 3페이지(27개)를 불러옵니다.
  // (큰 화면에서도 스크롤이 생겨 '더 불러오기' 없이 이어서 불러오도록)
  async boardList(board, page, opts = {}) {
    const PER = 3;
    const first = (page - 1) * PER + 1;
    const r1 = await this.boardPage(board, first, opts);
    const seen = new Set(r1.list.map((x) => x.link));
    const list = r1.list.slice();
    let hasNext = r1.hasNextPage;
    if (hasNext) {
      const more = (p) => this.boardPage(board, p, opts).catch(() => ({ list: [], hasNextPage: false }));
      // 웹뷰는 무거워서 차례로, 일반 요청은 동시에 불러옵니다.
      const rest = [];
      if (this.useWebview) for (const p of [first + 1, first + 2]) rest.push(await more(p));
      else rest.push(...(await Promise.all([first + 1, first + 2].map(more))));
      for (const r of rest) for (const x of r.list) if (!seen.has(x.link)) seen.add(x.link) && list.push(x);
      hasNext = rest[1].hasNextPage;
    }
    return { list, hasNextPage: list.length > 0 && hasNext };
  }

  async boardPage(board, page, { sort = "", query = "" } = {}) {
    const q = [];
    if (query) {
      q.push("sfl=" + encodeURIComponent("wr_subject||wr_content"));
      q.push("stx=" + encodeURIComponent(query));
      q.push("sop=and");
    }
    if (sort) q.push("sst=" + encodeURIComponent(sort), "sod=desc");
    q.push("page=" + page);
    const url = `${this.baseUrl}/${board}?${q.join("&")}`;
    let html = await this.request(url);
    let res = this.parseBoardList(html, page);
    if (query && page === 1 && !res.list.length && !/logout\.php/.test(html)) {
      await this.loginForSearch();
      html = await this.request(url);
      res = this.parseBoardList(html, page);
    }
    return res;
  }

  getPopular(page) {
    return this.boardList(this.defaultBoard, page, { sort: "wr_hit" });
  }

  getLatestUpdates(page) {
    return this.boardList(this.defaultBoard, page);
  }

  filterValue(filters, type, def) {
    const f = (filters || []).find((x) => x.type === type);
    if (!f || !f.values) return def;
    return f.values[f.state]?.value ?? def;
  }

  // 전체 검색: 결과가 게시판별로 묶여 나오므로 영상 게시판 글만 모읍니다.
  async globalSearch(query, page, sort, retried = false) {
    const url =
      `${this.baseUrl}/bbs/search.php?sfl=${encodeURIComponent("wr_subject||wr_content")}` +
      `&stx=${encodeURIComponent(query)}&sop=and&result_type=all` +
      `&result_sort=${AVS_SEARCH_SORT[sort] || "newest"}&gr_id=&srows=10&onetable=&page=${page}`;
    const html = await this.request(url);
    const doc = new Document(html);
    const boards = new Set(AVS_BOARDS.map(([k]) => k));
    const seen = new Set();
    const list = [];
    for (const li of doc.select("li.search-result")) {
      const a = li.selectFirst(".search-result-title a[href]") || li.selectFirst("a.search-thumbnail[href]");
      if (!a) continue;
      const link = this.postPath(a.attr("href"));
      if (!link || seen.has(link) || !boards.has(link.split("/")[1])) continue;
      seen.add(link);
      const img = li.selectFirst("a.search-thumbnail img");
      list.push({
        name: this.text(li.selectFirst(".search-result-title a")),
        link,
        imageUrl: this.image(img ? img.attr("data-src") || img.attr("src") : ""),
      });
    }
    // "1 / 4 페이지"
    const m = /(\d+)\s*\/\s*(\d+)\s*페이지/.exec(this.text(doc.selectFirst(".discover-summary")) || html);
    const hasNext = m ? Number(m[1]) < Number(m[2]) : this.maxPage(doc, page) > page;
    if (!list.length && page === 1 && !retried && !/logout\.php/.test(html)) {
      await this.loginForSearch();
      return this.globalSearch(query, page, sort, true);
    }
    return { list, hasNextPage: list.length > 0 && hasNext };
  }

  // 비로그인 상태에서 검색 결과가 비면: 아이디가 설정돼 있으면 로그인하고, 없으면 안내합니다.
  async loginForSearch() {
    if (!this.hasLogin)
      throw new Error("검색 결과가 없습니다. 로그인하지 않은 상태라 검색이 안 될 수 있어요. 확장 설정에 아이디·비밀번호를 넣거나 웹뷰에서 로그인해 주세요.");
    await this.login();
  }

  async search(query, page, filters) {
    const board = this.filterValue(filters, "board", "");
    const sort = this.filterValue(filters, "sort", "");
    query = String(query || "").trim();
    if (!query) return this.boardList(board || this.defaultBoard, page, { sort });
    if (!board) return this.globalSearch(query, page, sort);
    return this.boardList(board, page, { sort, query });
  }

  getFilterList() {
    const select = (type, name, values) => ({
      type_name: "SelectFilter",
      type,
      name,
      state: 0,
      values: values.map(([value, label]) => ({ type_name: "SelectOption", name: label, value })),
    });
    return [
      { type_name: "HeaderFilter", name: "게시판을 '전체'로 두고 검색하면 모든 영상 게시판에서 찾습니다." },
      select("board", "게시판", [["", "전체 (검색할 때)"], ...AVS_BOARDS]),
      select("sort", "정렬", AVS_SORTS),
    ];
  }

  // ---------- 상세 ----------

  async getDetail(url) {
    const path = this.postPath(url);
    if (!path) throw new Error("올바른 AVsee 게시글 주소가 아닙니다.");
    const html = await this.request(this.baseUrl + path);
    const doc = new Document(html);

    const h1 = doc.selectFirst(".view-wrap h1") || doc.selectFirst("h1");
    const name = (h1 && (h1.attr("content") || this.text(h1))) || path;
    const img = doc.selectFirst(".view-img img") || doc.selectFirst(".view-content img");
    const content = doc.selectFirst(".view-content");

    // 본문: <h2>원제 - 번역 제목</h2> 출연 : … / 출시일 : … / 재생시간 : …
    const lines = [];
    const h2 = content ? this.text(content.selectFirst("h2")) : "";
    if (h2) lines.push(h2);
    const raw = content ? String(content.text || "") : "";
    const field = (label) => {
      const m = new RegExp(label + "\\s*:\\s*([^\\n]+?)(?=\\s*(?:출연|출시일|재생시간|다운로드 링크|$))").exec(
        raw.replace(/\s+/g, " "),
      );
      return m ? m[1].trim() : "";
    };
    const cast = field("출연");
    const release = field("출시일");
    const runtime = field("재생시간");
    if (cast) lines.push("출연: " + cast);
    if (release) lines.push("출시일: " + release);
    if (runtime) lines.push("재생시간: " + runtime);
    const board = AVS_BOARDS.find(([k]) => path.startsWith(`/${k}/`));
    if (board) lines.push("게시판: " + board[1]);

    const tags = doc
      .select(".view-tag a")
      .map((a) => this.text(a).replace(/^[#@]/, ""))
      .filter(Boolean);

    let dateUpload = null;
    const pub = doc.selectFirst("[itemprop=datePublished]");
    const pm = /(\d{4}-\d{2}-\d{2})\D*(\d{2}:\d{2}:\d{2})?/.exec(pub ? pub.attr("content") : "");
    if (pm) {
      const t = Date.parse(`${pm[1]}T${pm[2] || "00:00:00"}+09:00`);
      if (Number.isFinite(t)) dateUpload = String(t);
    }

    // 표지: 본문 이미지, 없으면 원본 이미지 보기 링크(view_image.php?bo_table=&fn=)에서 주소를 만듭니다.
    let imageUrl = this.image(img ? img.attr("src") : "");
    if (!imageUrl) {
      const vi = doc.selectFirst("a.view_image");
      const m = /bo_table=([a-z0-9_]+)&(?:amp;)?fn=([^&"]+)/i.exec(vi ? vi.attr("href") : "");
      if (m) imageUrl = `https://files.avsee.is/data/file/${m[1]}/${m[2]}`;
    }

    return {
      name: String(name).replace(/\s+/g, " ").trim(),
      link: path,
      imageUrl,
      description: lines.join("\n"),
      author: cast,
      genre: tags,
      status: 1,
      episodes: [{ name: "재생", url: path, dateUpload }],
    };
  }

  // ---------- 재생 ----------
  // 1) 상세 페이지 본문의 플레이어(iframe) 주소를 찾고
  // 2) 플레이어 페이지 HTML에 m3u8/mp4 주소가 그대로 있으면 그걸 쓰고
  // 3) 없으면 플레이어 페이지를 앱의 웹뷰로 열어, 플레이어가 실제로 불러온 영상 주소를 가져옵니다.
  async getVideoList(url) {
    const path = this.postPath(url);
    const html = await this.request(this.baseUrl + path);
    const doc = new Document(html);
    const frames = doc
      .select(".view-content iframe, .view-wrap iframe")
      .map((f) => this.image(f.attr("src") || f.attr("data-src")))
      .filter((s) => /^https?:\/\//i.test(s));

    // 찾은 영상 주소 목록. 실제 Video 객체는 마지막에 만듭니다(HLS는 프록시 항목도 함께).
    const found = [];
    const add = (u, referer, ua, label) => {
      u = String(u).replace(/\\\//g, "/");
      if (!/^https?:\/\//i.test(u) || found.some((v) => v.url === u)) return;
      found.push({ url: u, referer, ua: ua || AVS_UA, label: label || "" });
    };

    // 플레이어 주소: /player/player.php?720=http://cdn.apiavsee.com/....mp4 처럼 화질=영상주소 형태.
    // 1) 플레이어를 웹뷰로 열어 브라우저가 실제로 재생하는 주소를 먼저 넣고
    // 2) 플레이어 주소에 들어 있는 영상 주소(화질별)를 예비 항목으로 넣습니다.
    for (const src of frames) await this.sniffPlayer(src, add, 0);
    for (const src of frames) {
      const q = String(src.split("?")[1] || "").split("&");
      for (const pair of q) {
        const i = pair.indexOf("=");
        if (i < 0) continue;
        const key = decodeURIComponent(pair.slice(0, i));
        let val = pair.slice(i + 1);
        try {
          val = decodeURIComponent(val);
        } catch (e) {}
        if (/^https?:\/\/\S+\.(mp4|m3u8)(\?|$)/i.test(val)) add(val, src, AVS_UA, /^\d+$/.test(key) ? key + "p" : key);
      }
    }
    // 그래도 없으면 상세·플레이어 HTML에 적힌 주소를 찾습니다.
    if (!found.length) {
      for (const m of String(html).matchAll(/https?:(?:\\?\/){2}[^"'\s<>]+?\.(?:m3u8|mp4)(?:\?[^"'\s<>]*)?/gi)) add(m[0], this.baseUrl + path);
    }
    if (!frames.length && !found.length)
      throw new Error("이 글에서 플레이어를 찾지 못했습니다. 웹뷰 버튼으로 사이트에서 직접 보세요.");
    if (!found.length)
      throw new Error("이 영상의 재생 주소를 찾지 못했습니다. 웹뷰 버튼으로 사이트에서 직접 보세요.");
    return this.toVideos(found);
  }

  // 영상 서버에는 플레이어 주소를 Referer/Origin으로, 웹뷰가 쓴 User-Agent를 그대로 보냅니다.
  // HLS(m3u8)는 Glitch HLS 프록시를 거친 항목을 먼저 넣습니다: 영상 조각 요청에도 같은 헤더를 붙여 주고
  // Glitch의 네트워크 경로(SNI 우회 등)로 받아 옵니다. 직접 재생 항목도 함께 넣어 고를 수 있게 합니다.
  async toVideos(found) {
    const videos = [];
    for (const f of found) {
      const origin = (/^https?:\/\/[^/]+/i.exec(f.referer) || [this.baseUrl])[0];
      const host = (/^https?:\/\/([^/]+)/i.exec(f.url) || [, ""])[1];
      const headers = { "User-Agent": f.ua, Referer: origin + "/", Origin: origin };
      const isHls = /\.m3u8(\?|$)/i.test(f.url);
      if (isHls && typeof createHlsProxyUrl === "function") {
        try {
          const local = await createHlsProxyUrl(f.url, headers);
          if (local) videos.push({ url: local, originalUrl: f.url, quality: `HLS 프록시 · ${host}`, headers });
        } catch (e) {}
      }
      const tag = f.label ? `${f.label} · ` : "웹뷰 확인 · ";
      videos.push({ url: f.url, originalUrl: f.url, quality: `${tag}${isHls ? "HLS" : "MP4"} · ${host}`, headers });
    }
    return videos;
  }

  // 플레이어 페이지를 웹뷰로 열고 <video> 주소와 브라우저가 불러온 m3u8/mp4 주소를 모읍니다.
  // 플레이어 안에 또 iframe이 있으면 한 단계 더 들어갑니다.
  async sniffPlayer(src, add, depth) {
    const script = `(function () {
      var tries = 0, urls = {}, frames = {};
      var grab = function () {
        document.querySelectorAll("video, video source").forEach(function (v) {
          var u = v.currentSrc || v.src || v.getAttribute("src") || "";
          if (/^https?:/i.test(u)) urls[u] = 1;
        });
        try {
          performance.getEntriesByType("resource").forEach(function (e) {
            if (/\\.(m3u8|mp4)(\\?|$)/i.test(e.name)) urls[e.name] = 1;
          });
        } catch (e) {}
        document.querySelectorAll("iframe").forEach(function (f) { if (/^https?:/i.test(f.src)) frames[f.src] = 1; });
        var v = document.querySelector("video");
        if (v && v.paused) { try { v.muted = true; v.play(); } catch (e) {} }
        var btn = document.querySelector(".vjs-big-play-button, .jw-display-icon-container, .plyr__control--overlaid, .play-button, button[aria-label*=Play]");
        if (btn && tries % 4 === 1) { try { btn.click(); } catch (e) {} }
      };
      var timer = setInterval(function () {
        tries++; grab();
        var n = Object.keys(urls).length;
        if ((n && tries > 4) || tries > 40) {
          clearInterval(timer);
          window.flutter_inappwebview.callHandler("setResponse", JSON.stringify({ urls: Object.keys(urls), frames: Object.keys(frames), ua: navigator.userAgent }));
        }
      }, 500);
    })();`;
    let out = null;
    try {
      const raw = await evaluateJavascriptViaWebview(src, { Referer: this.baseUrl + "/" }, [script], 30);
      out = JSON.parse(String(raw || "null"));
    } catch (e) {
      return;
    }
    if (!out) return;
    for (const u of out.urls || []) add(u, src, out.ua);
    if (!(out.urls || []).length && depth < 1)
      for (const f of (out.frames || []).slice(0, 2)) await this.sniffPlayer(f, add, depth + 1);
  }
}
