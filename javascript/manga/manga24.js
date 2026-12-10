// 망가24 (ko.manga24.net) - 성인 망가 (워드프레스 Madara 테마)
// 목록: /manga/page/N/?m_orderby=…, 장르: /manga-genre/{장르}/page/N/, 검색: /page/N/?s=…&post_type=wp-manga
// 회차 목록: {작품주소}ajax/chapters/ (POST), 이미지: .wp-manga-chapter-img
const mangayomiSources = [
  {
    id: 363882887,
    name: "망가24",
    lang: "ko",
    baseUrl: "https://ko.manga24.net",
    apiUrl: "",
    iconUrl: "https://raw.githubusercontent.com/rewq4434/mangayomi-ext/main/icon/manga24.png",
    typeSource: "single",
    itemType: 0,
    isManga: true,
    isNsfw: true,
    hasCloudflare: false,
    version: "1.0.0",
    dateFormat: "",
    dateFormatLocale: "",
    pkgPath: "javascript/manga/manga24.js",
  },
];

const M24_UA =
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36";

const M24_SORTS = [
  ["latest", "최근 업데이트"],
  ["views", "조회수"],
  ["trending", "트렌딩"],
  ["new-manga", "새 작품"],
  ["rating", "평점"],
  ["alphabet", "가나다순"],
];
const M24_GENRES = [
  ["", "전체"],
  ["망가", "망가"],
  ["만화책", "만화책"],
  ["소설", "소설"],
  ["성인화보", "성인화보"],
  ["판타지", "판타지"],
  ["근친", "근친"],
  ["엄마", "엄마"],
  ["유부녀", "유부녀"],
  ["아줌마", "아줌마"],
  ["불륜", "불륜"],
  ["네토라레", "네토라레"],
  ["교사", "교사"],
  ["모범생", "모범생"],
  ["레즈", "레즈"],
  ["그룹", "그룹"],
  ["가슴", "가슴"],
  ["모유", "모유"],
  ["임신", "임신"],
  ["매춘", "매춘"],
  ["변태", "변태"],
  ["속박", "속박"],
  ["bdsm", "BDSM"],
  ["강간", "강간"],
  ["항문", "항문"],
];

class DefaultExtension extends MProvider {
  get supportsLatest() {
    return true;
  }

  // 사이트 주소 설정값(없거나 잘못되면 기본 주소). Glitch는 이 값을 웹뷰 주소로도 씁니다.
  get baseUrl() {
    const pref = String(new SharedPreferences().get("base_url") || "").trim().replace(/\/+$/, "");
    return /^https?:\/\/[^\s/@]+$/i.test(pref) ? pref : this.source.baseUrl;
  }

  get client() {
    return this._client || (this._client = new Client({ timeout: 25, connectTimeout: 10 }));
  }

  getHeaders(url) {
    return { "User-Agent": M24_UA, Referer: this.baseUrl + "/" };
  }

  getSourcePreferences() {
    return [
      {
        key: "base_url",
        editTextPreference: {
          title: "사이트 주소",
          summary: "주소가 바뀌면 새 주소를 입력하세요. 비우면 기본 주소를 사용합니다.",
          value: "",
          dialogTitle: "사이트 주소",
          dialogMessage: "예: https://ko.manga24.net",
        },
      },
    ];
  }

  // ---------- 요청 ----------

  async fetchHtml(url, { method = "GET", headers = {} } = {}) {
    let last = null;
    for (let i = 0; i < 2; i++) {
      try {
        const h = { ...this.getHeaders(), ...headers };
        const res = method === "POST" ? await this.client.post(url, h, "") : await this.client.get(url, h);
        const body = String(res.body || "");
        if (/<title>\s*(Just a moment|Attention Required)/i.test(body))
          throw new Error("Cloudflare 확인이 필요합니다. 웹뷰에서 사이트를 한 번 연 뒤 다시 시도해 주세요.");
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

  // 전체 주소 → 사이트 안 경로 (도메인이 바뀌어도 서재 링크가 그대로 동작하도록 경로만 저장)
  path(url) {
    return String(url || "")
      .trim()
      .replace(/&amp;/g, "&")
      .replace(/^https?:\/\/[^/]+/i, "")
      .split("#")[0];
  }

  abs(path) {
    const p = String(path || "").trim();
    if (/^https?:\/\//i.test(p)) return p;
    return this.baseUrl + (p.startsWith("/") ? "" : "/") + p;
  }

  text(el) {
    return el ? String(el.text || "").replace(/\s+/g, " ").trim() : "";
  }

  // lazyload 이미지: data-src → data-lazy-src → srcset 첫 주소 → src (기본 자리표시 이미지는 제외)
  image(img) {
    if (!img) return "";
    const cands = [img.attr("data-src"), img.attr("data-lazy-src"), (img.attr("data-srcset") || "").split(/\s+/)[0], img.attr("src")];
    for (let c of cands) {
      c = String(c || "").trim();
      if (!c || c.startsWith("data:") || /dflazy\.jpg/i.test(c)) continue;
      if (c.startsWith("//")) c = "https:" + c;
      return /^https?:\/\//i.test(c) ? c : this.abs(c);
    }
    return "";
  }

  // ---------- 목록 ----------

  parseCards(html, page) {
    const doc = new Document(html);
    const list = [];
    const seen = new Set();
    // 목록 카드(.page-item-detail)와 검색 결과(.c-tabs-item__content)를 모두 처리합니다.
    for (const card of doc.select(".page-item-detail, .c-tabs-item__content")) {
      const a = card.selectFirst(".post-title a[href]") || card.selectFirst("a[href*='/manga/']");
      if (!a) continue;
      const link = this.path(a.attr("href"));
      if (!/^\/manga\/[^/]+\/?$/.test(link) || seen.has(link)) continue;
      seen.add(link);
      list.push({
        name: this.text(a) || this.text(card.selectFirst(".post-title")),
        link,
        imageUrl: this.image(card.selectFirst("img")),
      });
    }
    // 다음 페이지: <head>의 <link rel="next"> 또는 본문의 /page/N+1/ 링크
    const next = `/page/${page + 1}/`;
    const hasNext =
      !!doc.selectFirst('link[rel="next"]') || doc.select("a[href]").some((a) => String(a.attr("href")).includes(next));
    // 검색 결과 페이지는 다음 페이지 링크 대신 "227 결과에 대한" 같은 전체 개수만 보여줍니다(한 페이지 12개).
    let more = hasNext;
    const heading = this.text(doc.selectFirst(".c-blog__heading h1"));
    const total = /(\d+)\s*(?:결과|results?)/i.exec(heading);
    if (!more && total) more = page * 12 < Number(total[1]);
    return { list, hasNextPage: list.length > 0 && more };
  }

  async listPage(page, { sort = "latest", genre = "" } = {}) {
    const base = genre ? `/manga-genre/${encodeURIComponent(genre)}` : "/manga";
    const url = `${this.baseUrl}${base}/${page > 1 ? `page/${page}/` : ""}?m_orderby=${encodeURIComponent(sort)}`;
    return this.parseCards(await this.fetchHtml(url), page);
  }

  getPopular(page) {
    return this.listPage(page, { sort: "views" });
  }

  getLatestUpdates(page) {
    return this.listPage(page, { sort: "latest" });
  }

  filterValue(filters, type, def) {
    const f = (filters || []).find((x) => x.type === type);
    if (!f || !f.values) return def;
    return f.values[f.state]?.value ?? def;
  }

  async search(query, page, filters) {
    query = String(query || "").trim();
    const sort = this.filterValue(filters, "sort", "latest");
    const genre = this.filterValue(filters, "genre", "");
    if (!query) return this.listPage(page, { sort, genre });
    const url =
      `${this.baseUrl}/${page > 1 ? `page/${page}/` : ""}?s=${encodeURIComponent(query)}` +
      `&post_type=wp-manga&m_orderby=${encodeURIComponent(sort)}`;
    return this.parseCards(await this.fetchHtml(url), page);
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
      { type_name: "HeaderFilter", name: "검색어가 있으면 정렬만 적용되고 장르는 무시됩니다." },
      select("sort", "정렬", M24_SORTS),
      select("genre", "장르", M24_GENRES),
    ];
  }

  // ---------- 상세 ----------

  // "10월 14, 2020" / "2020-10-14" / "3 시간 전" 같은 날짜를 ms 문자열로
  parseDate(s) {
    s = String(s || "").trim();
    let m = /(\d{1,2})월\s*(\d{1,2}),\s*(\d{4})/.exec(s);
    if (m) return this.kstDate(m[3], m[1], m[2]);
    m = /(\d{4})[-.](\d{1,2})[-.](\d{1,2})/.exec(s);
    if (m) return this.kstDate(m[1], m[2], m[3]);
    m = /(\d+)\s*(초|분|시간|일|주|개월|달|년)\s*전/.exec(s) || /(\d+)\s*(second|minute|hour|day|week|month|year)s?\s*ago/i.exec(s);
    if (m) {
      const n = Number(m[1]);
      const unit = { 초: 1, second: 1, 분: 60, minute: 60, 시간: 3600, hour: 3600, 일: 86400, day: 86400, 주: 604800, week: 604800, 개월: 2592000, 달: 2592000, month: 2592000, 년: 31536000, year: 31536000 }[m[2].toLowerCase()];
      return unit ? String(Date.now() - n * unit * 1000) : null;
    }
    return null;
  }

  kstDate(y, mo, d) {
    const t = Date.parse(`${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}T00:00:00+09:00`);
    return Number.isFinite(t) ? String(t) : null;
  }

  // 날짜 칸: 글자("10월 14, 2020") 또는 새 회차의 <a title="3 시간 전">
  releaseText(li) {
    const el = li.selectFirst(".chapter-release-date");
    if (!el) return "";
    const t = this.text(el);
    if (t) return t;
    const a = el.selectFirst("a");
    return a ? String(a.attr("title") || "") : "";
  }

  // "상태" 같은 항목 값을 읽습니다 (.post-content_item 의 제목/내용 쌍).
  info(doc) {
    const out = {};
    for (const item of doc.select(".post-content_item")) {
      const k = this.text(item.selectFirst(".summary-heading"));
      const v = this.text(item.selectFirst(".summary-content"));
      if (k) out[k] = v;
    }
    return out;
  }

  async getDetail(url) {
    let path = this.path(url).split("?")[0];
    const m = /^\/manga\/[^/]+/.exec(path);
    if (!m) throw new Error("올바른 망가24 작품 주소가 아닙니다.");
    path = m[0] + "/";
    const html = await this.fetchHtml(this.abs(path));
    const doc = new Document(html);

    const name = this.text(doc.selectFirst(".post-title h1")) || this.text(doc.selectFirst("h1"));
    if (!name) throw new Error("작품 정보를 찾을 수 없습니다.");
    const info = this.info(doc);
    const genre = doc.select(".genres-content a").map((a) => this.text(a)).filter(Boolean);
    const authors = doc.select(".author-content a").map((a) => this.text(a)).filter(Boolean);
    const artists = doc.select(".artist-content a").map((a) => this.text(a)).filter(Boolean);
    const statusText = info["상태"] || info["Status"] || "";
    const status = /완결|completed|end/i.test(statusText) ? 1 : /연재|ongoing/i.test(statusText) ? 0 : 5;
    const desc = this.text(doc.selectFirst(".summary__content")) || this.text(doc.selectFirst(".description-summary"));

    // 회차 목록: Madara 방식 POST {작품주소}ajax/chapters/
    let chHtml = "";
    try {
      chHtml = await this.fetchHtml(this.abs(path) + "ajax/chapters/", {
        method: "POST",
        headers: { "X-Requested-With": "XMLHttpRequest", Referer: this.abs(path) },
      });
    } catch (e) {}
    // 응답이 <html> 없는 조각이라 감싸서 읽습니다.
    let items = new Document(`<html><body>${chHtml || ""}</body></html>`).select("li.wp-manga-chapter");
    if (!items.length) items = doc.select("li.wp-manga-chapter"); // 상세 페이지에 바로 들어 있는 경우

    let chapters = [];
    const seen = new Set();
    for (const li of items) {
      const a = li.selectFirst("a[href]");
      if (!a) continue;
      const cpath = this.path(a.attr("href"));
      if (!cpath || seen.has(cpath)) continue;
      seen.add(cpath);
      chapters.push({
        name: this.text(a) || "회차",
        url: cpath,
        dateUpload: this.parseDate(this.releaseText(li)),
        scanlator: null,
      });
    }
    // 이 사이트는 1화부터 오래된 순으로 주므로, 앱이 기대하는 최신 회차 먼저 순서로 뒤집습니다.
    const num = (c) => Number((/(\d+(?:\.\d+)?)\s*화/.exec(c.name) || /(\d+(?:\.\d+)?)/.exec(c.name) || [])[1]);
    if (chapters.length > 1 && num(chapters[0]) < num(chapters[chapters.length - 1])) chapters.reverse();

    const lines = [];
    if (desc) lines.push(desc);
    if (info["순위"]) lines.push("순위: " + info["순위"]);
    return {
      name,
      link: path,
      imageUrl: this.image(doc.selectFirst(".summary_image img")),
      description: lines.join("\n\n"),
      author: authors.join(", "),
      artist: artists.join(", "),
      genre,
      status,
      chapters,
    };
  }

  // ---------- 이미지 ----------

  async getPageList(url) {
    const html = await this.fetchHtml(this.abs(this.path(url)));
    const doc = new Document(html);
    let imgs = doc.select(".reading-content img.wp-manga-chapter-img");
    if (!imgs.length) imgs = doc.select(".reading-content img");
    const pages = [];
    for (const img of imgs) {
      const u = this.image(img);
      if (u && !pages.includes(u)) pages.push(u);
    }
    if (!pages.length) throw new Error("이 회차에서 이미지를 찾지 못했습니다. 웹뷰로 확인해 주세요.");
    const headers = this.getHeaders();
    return pages.map((u) => ({ url: u, headers }));
  }
}
