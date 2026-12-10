// 블랙툰 (blacktoon571.com) - 웹툰
// 사이트는 작품 목록 전체를 큰 데이터 파일 두 개(연재 webtoon_1.js, 완결 webtoon_0.js)로 받아 브라우저에서 거르고 정렬합니다.
// 데이터·이미지 서버 주소는 /data/config.js 에 있고 자주 바뀌므로 매번(10분 캐시) 읽어 옵니다.
// 회차 목록: {inc_url1}/data/toonlist/{작품번호}.js, 회차 이미지: /webtoons/{작품}/{회차}.html 의 img[o_src]
const mangayomiSources = [
  {
    id: 844124456,
    name: "블랙툰",
    lang: "ko",
    baseUrl: "https://blacktoon571.com",
    apiUrl: "",
    iconUrl: "https://raw.githubusercontent.com/rewq4434/mangayomi-ext/main/icon/blacktoon.png",
    typeSource: "single",
    itemType: 0,
    isManga: true,
    isNsfw: true,
    hasCloudflare: false,
    version: "1.0.0",
    dateFormat: "",
    dateFormatLocale: "",
    pkgPath: "javascript/manga/blacktoon.js",
  },
];

const BT_UA =
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36";
const BT_PAGE_SIZE = 60;

const BT_TAGS = [
  ["0", "전체"], ["1", "학원"], ["2", "액션"], ["3", "SF"], ["4", "스토리"], ["5", "판타지"],
  ["6", "BL/백합"], ["7", "개그/코미디"], ["8", "연애/순정"], ["9", "드라마"], ["10", "로맨스"],
  ["11", "시대극"], ["12", "스포츠"], ["13", "일상"], ["14", "추리/미스터리"], ["15", "공포/스릴러"],
  ["16", "성인"], ["17", "옴니버스"], ["18", "에피소드"], ["19", "무협"], ["20", "소년"], ["99", "기타"],
];
const BT_DAYS = [
  ["0", "전체"], ["1", "월"], ["2", "화"], ["3", "수"], ["4", "목"], ["5", "금"], ["6", "토"], ["7", "일"], ["10", "열흘"],
];
const BT_PLATFORMS = [
  ["0", "전체"], ["1", "네이버"], ["2", "다음"], ["3", "카카오"], ["4", "레진"], ["5", "투믹스"], ["6", "탑툰"],
  ["7", "코미카"], ["8", "배틀코믹"], ["9", "코믹GT"], ["10", "케이툰"], ["11", "애니툰"], ["12", "폭스툰"],
  ["13", "피너툰"], ["14", "봄툰"], ["15", "코미코"], ["16", "무툰"], ["17", "기타"],
];
const BT_KINDS = [
  ["1", "연재"],
  ["0", "완결"],
  ["all", "전체"],
];
const BT_SORTS = [
  ["new", "최신 업데이트"],
  ["hot", "인기 (조회수)"],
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
    return this._client || (this._client = new Client({ timeout: 40, connectTimeout: 10 }));
  }

  getHeaders(url) {
    return { "User-Agent": BT_UA, Referer: this.baseUrl + "/" };
  }

  getSourcePreferences() {
    return [
      {
        key: "base_url",
        editTextPreference: {
          title: "사이트 주소",
          summary: "도메인 숫자가 바뀌면(571 → 572 …) 새 주소를 입력하세요. 비우면 기본 주소를 사용합니다.",
          value: "",
          dialogTitle: "사이트 주소",
          dialogMessage: "예: https://blacktoon571.com",
        },
      },
    ];
  }

  // ---------- 요청 ----------

  async get(url) {
    let last = null;
    for (let i = 0; i < 2; i++) {
      try {
        const res = await this.client.get(url, this.getHeaders());
        if (res.statusCode >= 200 && res.statusCode < 300) return this.utf8Fix(String(res.body || ""));
        last = new Error(`사이트 요청에 실패했습니다 (HTTP ${res.statusCode}).`);
        if (![408, 429, 500, 502, 503, 504].includes(res.statusCode)) break;
      } catch (e) {
        last = e;
      }
    }
    throw last;
  }

  // 메인 사이트는 Content-Type에 charset이 없어 앱이 UTF-8 본문을 Latin-1로 읽습니다(한글 깨짐).
  // 모든 글자가 0xFF 이하이고 높은 바이트가 있을 때만 UTF-8로 다시 해석합니다(정상 한글은 그대로 둠).
  utf8Fix(body) {
    if (!/[\x80-\xff]/.test(body) || /[^\x00-\xff]/.test(body)) return body;
    try {
      return decodeURIComponent(body.replace(/[%\x80-\xff]/g, (c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0")));
    } catch (e) {
      return body;
    }
  }

  // /data/config.js: var img_domain = "https://cdn.../"; inc_url1 = "https://..."; img_per3 = "20"; …
  async config() {
    if (this._cfg && Date.now() - this._cfgAt < 10 * 60 * 1000) return this._cfg;
    const js = await this.get(`${this.baseUrl}/data/config.js?m=${Date.now()}`);
    const cfg = {};
    for (const m of js.matchAll(/(?:var\s+)?([a-z_0-9]+)\s*=\s*["']([^"']*)["']/gi)) cfg[m[1]] = m[2];
    if (!cfg.inc_url2 || !cfg.img_domain) throw new Error("사이트 설정(config.js)을 읽지 못했습니다. 사이트 주소를 확인해 주세요.");
    this._cfg = cfg;
    this._cfgAt = Date.now();
    return cfg;
  }

  // 작품 데이터 파일(연재 1 / 완결 0)을 받아 배열로. 파일이 커서(수 MB) 10분간 기억합니다.
  async toons(kind) {
    const key = "_toons" + kind;
    const hit = this[key];
    if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.list;
    const cfg = await this.config();
    const js = await this.get(`${cfg.inc_url2.replace(/\/+$/, "")}/webtoon_${kind}.js?s=${Date.now()}`);
    const a = js.indexOf("[");
    const b = js.lastIndexOf("]");
    if (a < 0 || b < a) throw new Error("작품 목록을 읽지 못했습니다.");
    const list = JSON.parse(js.slice(a, b + 1)).map((r) => ({ ...r, kind }));
    this[key] = { list, at: Date.now() };
    return list;
  }

  cover(cfg, r) {
    const p = String(r.p || "").replace("_x4", "").replace("_x3", "");
    if (!p) return "";
    const dom = (r.up === "2" ? cfg.img_domain8 : cfg.img_domain) || cfg.img_domain;
    return dom.replace(/\/+$/, "") + "/" + p.replace(/^\/+/, "");
  }

  async toCards(rows, page) {
    const cfg = await this.config();
    const slice = rows.slice((page - 1) * BT_PAGE_SIZE, page * BT_PAGE_SIZE);
    return {
      list: slice.map((r) => ({ name: String(r.t || "").trim(), link: `/webtoon/${r.x}.html`, imageUrl: this.cover(cfg, r) })),
      hasNextPage: slice.length > 0 && page * BT_PAGE_SIZE < rows.length,
    };
  }

  sortRows(rows, sort) {
    const key = sort === "hot" ? "h" : "d";
    return rows.slice().sort((a, b) => (Number(b[key]) || 0) - (Number(a[key]) || 0));
  }

  async getPopular(page) {
    return this.toCards(this.sortRows(await this.toons(1), "hot"), page);
  }

  async getLatestUpdates(page) {
    return this.toCards(this.sortRows(await this.toons(1), "new"), page);
  }

  filterValue(filters, type, def) {
    const f = (filters || []).find((x) => x.type === type);
    if (!f || !f.values) return def;
    return f.values[f.state]?.value ?? def;
  }

  async search(query, page, filters) {
    const kind = this.filterValue(filters, "kind", "1");
    const sort = this.filterValue(filters, "sort", "new");
    const day = this.filterValue(filters, "day", "0");
    const platform = this.filterValue(filters, "platform", "0");
    const tag = this.filterValue(filters, "tag", "0");
    const q = String(query || "").replace(/\s+/g, "").toUpperCase();

    // 검색어가 있으면 사이트처럼 연재·완결 모두에서 제목·작가로 찾습니다.
    const kinds = q || kind === "all" ? [1, 0] : [Number(kind)];
    let rows = [];
    for (const k of kinds) rows = rows.concat(await this.toons(k));
    rows = rows.filter((r) => {
      if (q) {
        const t = String(r.t || "").replace(/\s+/g, "").toUpperCase();
        const au = String(r.au || "").replace(/\s+/g, "").toUpperCase();
        if (!t.includes(q) && !au.includes(q)) return false;
      }
      if (day !== "0" && String(r.pd) !== day) return false;
      if (platform !== "0" && String(r.c) !== platform) return false;
      if (tag !== "0" && !String(r.tag || "").includes(`,${tag},`)) return false;
      return true;
    });
    return this.toCards(this.sortRows(rows, sort), page);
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
      { type_name: "HeaderFilter", name: "검색어가 있으면 연재·완결 모두에서 제목·작가로 찾고, 나머지 필터도 함께 적용됩니다." },
      select("kind", "구분", BT_KINDS),
      select("sort", "정렬", BT_SORTS),
      select("day", "연재 요일", BT_DAYS),
      select("platform", "플랫폼", BT_PLATFORMS),
      select("tag", "장르", BT_TAGS),
    ];
  }

  // ---------- 상세 ----------

  toonId(url) {
    const m = /\/webtoons?\/(\d+)/.exec(String(url));
    if (!m) throw new Error("올바른 블랙툰 작품 주소가 아닙니다.");
    return m[1];
  }

  async getDetail(url) {
    const id = this.toonId(url);
    const cfg = await this.config();
    const [html, clistJs] = await Promise.all([
      this.get(`${this.baseUrl}/webtoon/${id}.html`),
      this.get(`${(cfg.inc_url1 || cfg.inc_url2).replace(/\/+$/, "")}/data/toonlist/${id}.js?v=${Date.now()}`),
    ]);

    // 작품 정보는 데이터 파일에서 (연재 → 완결 순으로 찾기), 줄거리는 상세 페이지 meta description
    let row = (await this.toons(1)).find((r) => String(r.x) === id);
    if (!row) row = (await this.toons(0)).find((r) => String(r.x) === id);
    const doc = new Document(html);
    const meta = doc.selectFirst('meta[name="description"]');
    const desc = meta ? String(meta.attr("content") || "").replace(/\s+/g, " ").trim() : "";
    const titleTag = doc.selectFirst("title");
    const name = row ? String(row.t).trim() : String(titleTag ? titleTag.text : "").split(/\s{2,}|BlackToon/)[0].trim();

    const tagName = Object.fromEntries(BT_TAGS);
    const platName = Object.fromEntries(BT_PLATFORMS);
    const dayName = Object.fromEntries(BT_DAYS);
    const genre = row ? String(row.tag || "").split(",").filter((t) => t && tagName[t]).map((t) => tagName[t]) : [];
    const lines = [];
    if (row && platName[row.c] && row.c !== "0") lines.push("플랫폼: " + platName[row.c]);
    if (row && dayName[row.pd] && row.pd !== "0" && row.kind === 1) lines.push("연재 요일: " + dayName[row.pd]);
    if (row && row.ag && row.ag !== "0") lines.push(row.ag + "세 이용가");
    if (desc) lines.push("", desc);

    // 회차 목록: var clist = [{id, t, u, d}, …] (오래된 순) → 최신 회차가 위로
    const a = clistJs.indexOf("[");
    const b = clistJs.lastIndexOf("]");
    let clist = [];
    try {
      clist = a >= 0 ? JSON.parse(clistJs.slice(a, b + 1)) : [];
    } catch (e) {
      throw new Error("회차 목록을 읽지 못했습니다.");
    }
    const chapters = clist
      .filter((c) => c && c.u)
      .map((c) => {
        const t = Date.parse(`${c.d}T00:00:00+09:00`);
        return {
          name: String(c.t || "").trim() || "회차",
          url: String(c.u).replace(/\\\//g, "/"),
          dateUpload: Number.isFinite(t) ? String(t) : null,
          scanlator: null,
        };
      })
      .reverse();

    return {
      name,
      link: `/webtoon/${id}.html`,
      imageUrl: row ? this.cover(cfg, row) : "",
      description: lines.join("\n").trim(),
      author: row ? String(row.au || "").trim() : "",
      genre,
      status: !row ? 5 : row.kind === 0 ? 1 : 0,
      chapters,
    };
  }

  // ---------- 이미지 ----------

  // 사이트 content.js의 getImageDomain과 같음: 앞에서부터 img_per3장은 img_domain3, 다음 img_per4장은 img_domain4 …
  imageDomain(cfg, i) {
    let acc = 0;
    for (const n of [3, 4, 5, 6, 7]) {
      acc += Number(cfg["img_per" + n] || 0);
      if (i < acc) return cfg["img_domain" + n] || cfg.img_domain;
    }
    return cfg.img_domain8 || cfg.img_domain;
  }

  async getPageList(url) {
    const cfg = await this.config();
    const path = String(url).replace(/^https?:\/\/[^/]+/i, "");
    const doc = new Document(await this.get(this.baseUrl + path));
    let imgs = doc.select("#toon_content_imgs img[o_src]");
    if (!imgs.length) imgs = doc.select("img[o_src]");
    const pages = imgs
      .map((img, i) => {
        const src = String(img.attr("o_src") || "").trim();
        if (!src) return "";
        if (/^https?:\/\//i.test(src)) return encodeURI(decodeURI(src));
        return this.imageDomain(cfg, i).replace(/\/+$/, "") + "/" + encodeURI(src.replace(/^\/+/, ""));
      })
      .filter(Boolean);
    if (!pages.length) throw new Error("이 회차에서 이미지를 찾지 못했습니다. 웹뷰로 확인해 주세요.");
    // 이미지 서버는 Referer가 없으면 403
    const headers = this.getHeaders();
    return pages.map((u) => ({ url: u, headers }));
  }
}
