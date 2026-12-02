// 四作 11 语共享元数据、翻译词典、分片寻址与站内超链接渲染（Worker 与浏览器共用）

export const SITE = 'https://eu5.wangyufeng.org'

export const LANGS = [
  { code: 'zh', native: '简体中文', bcp47: 'zh-Hans', locale: 'zh_CN' },
  { code: 'en', native: 'English', bcp47: 'en', locale: 'en_US' },
  { code: 'fr', native: 'Français', bcp47: 'fr', locale: 'fr_FR' },
  { code: 'de', native: 'Deutsch', bcp47: 'de', locale: 'de_DE' },
  { code: 'es', native: 'Español', bcp47: 'es', locale: 'es_ES' },
  { code: 'pt', native: 'Português', bcp47: 'pt-BR', locale: 'pt_BR' },
  { code: 'pl', native: 'Polski', bcp47: 'pl', locale: 'pl_PL' },
  { code: 'ru', native: 'Русский', bcp47: 'ru', locale: 'ru_RU' },
  { code: 'tr', native: 'Türkçe', bcp47: 'tr', locale: 'tr_TR' },
  { code: 'ja', native: '日本語', bcp47: 'ja', locale: 'ja_JP' },
  { code: 'ko', native: '한국어', bcp47: 'ko', locale: 'ko_KR' },
]

export const LANG_CODES = LANGS.map((l) => l.code)
export const LANG_SET = new Set(LANG_CODES)
export const LANG_MAP = Object.fromEntries(LANGS.map((l) => [l.code, l]))

export const GAME_LANGS = {
  eu5: ['zh', 'en', 'fr', 'de', 'es', 'pt', 'pl', 'ru', 'tr', 'ja', 'ko'],
  eu4: ['zh', 'en'],
  ck3: ['zh', 'en', 'fr', 'de', 'es', 'pl', 'ru', 'ja', 'ko'],
  v3:  ['zh', 'en', 'fr', 'de', 'es', 'pt', 'pl', 'ru', 'tr', 'ja', 'ko'],
}

export const GAME_LIST = ['eu5', 'eu4', 'ck3', 'v3']

export const GAMES = {
  eu5: {
    id: 'eu5', prefix: '', short: { zh: 'EU5', en: 'EU5' },
    name: { zh: '欧陆风云 5', en: 'Europa Universalis V', ja: 'Europa Universalis V', ko: '유로파 유니버설리스 V' },
    collection: '3838947253',
    mods: ['3830305546', '3833397845', '3838927963'],
    defaultKind: 'location',
    kinds: ['location', 'character', 'country', 'dynasty', 'culture', 'culture_group', 'language', 'language_family',
      'religion', 'religion_group', 'religious_school', 'religious_aspect', 'god', 'holy_site', 'chivalric_order'],
  },
  eu4: {
    id: 'eu4', prefix: 'eu4/', short: { zh: 'EU4', en: 'EU4' },
    name: { zh: '欧陆风云 4', en: 'Europa Universalis IV', ja: 'Europa Universalis IV', ko: '유로파 유니버설리스 IV' },
    mods: ['3833082096'],
    defaultKind: 'province',
    kinds: ['province', 'wonder'],
  },
  ck3: {
    id: 'ck3', prefix: 'ck3/', short: { zh: 'CK3', en: 'CK3' },
    name: { zh: '十字军之王 3', en: 'Crusader Kings III', ja: 'Crusader Kings III', ko: '크루세이더 킹즈 III' },
    mods: ['3846107142'],
    defaultKind: 'county',
    kinds: ['empire', 'titular_empire', 'kingdom', 'titular_kingdom', 'duchy', 'titular_duchy', 'county', 'barony',
      'character', 'house', 'culture', 'heritage', 'language', 'holy_site', 'project'],
  },
  v3: {
    id: 'v3', prefix: 'v3/', short: { zh: '维多利亚 3', en: 'Victoria 3', ja: 'Victoria 3', ko: '빅토리아 3' },
    name: { zh: '维多利亚 3', en: 'Victoria 3', ja: 'Victoria 3', ko: '빅토리아 3' },
    mods: ['3845677160'],
    defaultKind: 'state',
    kinds: ['region', 'state', 'hub', 'starting_country', 'formable_country', 'other_country',
      'character', 'trait', 'company', 'good', 'monument', 'culture', 'religion'],
  },
}

export const MODS = {
  3830305546: { game: 'eu5', ver: '1.5.0', zh: 'EU5 所有地块的描述', en: 'EU5 Descriptions for Every Tile', kinds: ['location'] },
  3833397845: { game: 'eu5', ver: '1.2.0', zh: 'EU5 所有历史人物的描述', en: 'EU5 Descriptions for Every Historical Character', kinds: ['character'] },
  3838927963: { game: 'eu5', ver: '1.5.0', zh: 'EU5 描述扩展：国家、文化、王朝及更多', en: 'EU5 Descriptions Expanded: Countries, Cultures, Dynasties & More',
    kinds: ['country', 'dynasty', 'culture', 'culture_group', 'language', 'language_family', 'religion', 'religion_group',
      'religious_school', 'religious_aspect', 'god', 'holy_site', 'chivalric_order'] },
  3833082096: { game: 'eu4', ver: '1.3.2', zh: 'EU4 每省历史与奇观介绍', en: 'EU4 Province & Great Project Descriptions', kinds: ['province', 'wonder'] },
  3846107142: { game: 'ck3', ver: '1.4.0', zh: 'CK3 更多词条描述', en: 'CK3 Descriptions Expanded', kinds: GAMES.ck3.kinds },
  3845677160: { game: 'v3', ver: '1.3.0', zh: '维多利亚 3 更多词条描述', en: 'Victoria 3 Descriptions Expanded', kinds: GAMES.v3.kinds },
}

export const UI = {
  zh: {
    site: 'H2O 的 P 社 Mod 百科', list: '条目索引', random: '随机', changelog: '更新日志', search: '跨四作搜索词条…',
    allGames: '全部', sources: '参考资料', from: '出自模组', onMap: '在地图上查看', community: '社区贡献',
    notfound: '没有找到这个条目', workshop: '创意工坊', collection: 'EU5 三件套合集', home: '首页',
    map: '地图', mapLoading: '正在载入地图', mapDetails: '详细图层加载中', mapDetailError: '详细图层暂时无法载入',
    mapFinding: '正在查询地块', mapEmpty: '这里没有地块', mapPickError: '查询失败，点击地块可重试',
    zoomIn: '放大地图', zoomOut: '缩小地图', coast: '海岸线：Natural Earth',
    entriesN: '篇', locsN: '个地块', peopleN: '位人物', readMore: '阅读全文', more: '显示全部',
    changes: (n) => `${n.toLocaleString('en-US')} 个条目`, unchanged: '这一版没有改动正文。',
    pages: '分页', prev: '上一页', next: '下一页',
    fallbackNotice: (avail) => `该模组暂未覆盖当前语言（已支持：${avail}），以下展示英文正文。`,
    siteDesc: 'H2O 制作的六款 P 社历史描述 Mod 全量多语种百科：涵盖《欧陆风云 5》《欧陆风云 4》《十字军之王 3》《维多利亚 3》共 66,907 条词条。',
    eu5Lead: (n) => `收录 H2O 为《欧陆风云 5》制作的三款描述 Mod 全部 ${n.toLocaleString()} 篇条目（11 种官方语言），点击地图任意地块即可查看相关介绍。`,
    portalLead: (game, n, langs) => `收录《${game}》描述 Mod 全部 ${n.toLocaleString()} 篇词条（支持 ${langs} 种官方语言），支持分类浏览、筛选表格与站内词条互链。`,
    changelogDesc: '六款 P 社描述 Mod 历次更新的逐条正文对比。',
    pickHint: '点击地图上的任意地块，这里会列出模组里与它相关的全部条目。',
    noresult: '没有匹配的词条', loading: '正在载入', filterAll: '搜索全部列…', rowsCount: (a, b) => `${a.toLocaleString()} / ${b.toLocaleString()}`,
    supportedLangs: '支持语种', browseAll: '查看全部',
  },
  en: {
    site: "H2O's Paradox Mod Wiki", list: 'Index', random: 'Random', changelog: 'Changelog', search: 'Search all 4 games…',
    allGames: 'All', sources: 'References', from: 'From the mod', onMap: 'View on map', community: 'Community',
    notfound: 'No such entry', workshop: 'Steam Workshop', collection: 'EU5 Mod Collection', home: 'Home',
    map: 'Map', mapLoading: 'Loading map', mapDetails: 'Loading detailed layers', mapDetailError: 'Detailed layers unavailable',
    mapFinding: 'Looking up location', mapEmpty: 'No location here', mapPickError: 'Lookup failed. Click to retry.',
    zoomIn: 'Zoom in', zoomOut: 'Zoom out', coast: 'Coastlines: Natural Earth',
    entriesN: 'entries', locsN: 'locations', peopleN: 'characters', readMore: 'Read full entry', more: 'Show all',
    changes: (n) => `${n.toLocaleString('en-US')} entries`, unchanged: 'No text changes in this version.',
    pages: 'Pages', prev: 'Previous', next: 'Next',
    fallbackNotice: (avail) => `This mod is not yet translated into this language (available: ${avail}). Showing English text.`,
    siteDesc: "Multilingual wiki of 66,907 historical descriptions across H2O's six Paradox grand strategy mods for EU5, EU4, CK3, and Victoria 3.",
    eu5Lead: (n) => `All ${n.toLocaleString()} entries from H2O's three Europa Universalis V description mods in 11 official languages. Click any location on the map to explore.`,
    portalLead: (game, n, langs) => `All ${n.toLocaleString()} entries from the ${game} description mod (${langs} languages), with category index, filterable tables and cross-links.`,
    changelogDesc: 'Entry-by-entry diffs across all six Paradox description mods.',
    pickHint: 'Click any location on the map to see every related mod entry.',
    noresult: 'No matching entries', loading: 'Loading', filterAll: 'Filter all columns…', rowsCount: (a, b) => `${a.toLocaleString()} / ${b.toLocaleString()}`,
    supportedLangs: 'Languages', browseAll: 'Browse all',
  },
  fr: {
    site: 'Wiki Mods Paradox de H2O', list: 'Index', random: 'Aléatoire', changelog: 'Journal', search: 'Rechercher (4 jeux)…',
    allGames: 'Tous', sources: 'Sources', from: 'Issu du mod', onMap: 'Voir sur la carte', community: 'Communauté',
    notfound: 'Article introuvable', workshop: 'Steam Workshop', collection: 'Collection EU5', home: 'Accueil',
    map: 'Carte', entriesN: 'articles', readMore: "Lire l'article", more: 'Tout afficher',
    fallbackNotice: (avail) => `Ce mod n'est pas encore traduit dans cette langue (disponible : ${avail}). Texte affiché en anglais.`,
    noresult: 'Aucun résultat', loading: 'Chargement', filterAll: 'Filtrer…', browseAll: 'Tout voir',
  },
  de: {
    site: 'H2Os Paradox-Mod-Wiki', list: 'Index', random: 'Zufällig', changelog: 'Änderungen', search: 'Alle 4 Spiele durchsuchen…',
    allGames: 'Alle', sources: 'Quellen', from: 'Aus dem Mod', onMap: 'Auf Karte zeigen', community: 'Community',
    notfound: 'Eintrag nicht gefunden', workshop: 'Steam Workshop', collection: 'EU5-Kollektion', home: 'Start',
    map: 'Karte', entriesN: 'Einträge', readMore: 'Weiterlesen', more: 'Alle anzeigen',
    fallbackNotice: (avail) => `Dieser Mod ist in dieser Sprache noch nicht verfügbar (${avail}). Englischer Text wird angezeigt.`,
    noresult: 'Keine Treffer', loading: 'Laden', filterAll: 'Filtern…', browseAll: 'Alle anzeigen',
  },
  es: {
    site: 'Wiki de Mods Paradox de H2O', list: 'Índice', random: 'Aleatorio', changelog: 'Cambios', search: 'Buscar en los 4 juegos…',
    allGames: 'Todos', sources: 'Referencias', from: 'Del mod', onMap: 'Ver en el mapa', community: 'Comunidad',
    notfound: 'Entrada no encontrada', workshop: 'Steam Workshop', collection: 'Colección EU5', home: 'Inicio',
    map: 'Mapa', entriesN: 'entradas', readMore: 'Leer completo', more: 'Mostrar todo',
    fallbackNotice: (avail) => `Este mod aún no está traducido a este idioma (disponible: ${avail}). Mostrando texto en inglés.`,
    noresult: 'Sin resultados', loading: 'Cargando', filterAll: 'Filtrar…', browseAll: 'Ver todo',
  },
  pt: {
    site: 'Wiki de Mods Paradox de H2O', list: 'Índice', random: 'Aleatório', changelog: 'Alterações', search: 'Buscar nos 4 jogos…',
    allGames: 'Todos', sources: 'Referências', from: 'Do mod', onMap: 'Ver no mapa', community: 'Comunidade',
    notfound: 'Artigo não encontrado', workshop: 'Steam Workshop', collection: 'Coleção EU5', home: 'Início',
    map: 'Mapa', entriesN: 'artigos', readMore: 'Ler completo', more: 'Mostrar tudo',
    fallbackNotice: (avail) => `Este mod ainda não está disponível neste idioma (disponível: ${avail}). Exibindo texto em inglês.`,
    noresult: 'Nenhum resultado', loading: 'Carregando', filterAll: 'Filtrar…', browseAll: 'Ver tudo',
  },
  pl: {
    site: 'Wiki Modów Paradox H2O', list: 'Indeks', random: 'Losowy', changelog: 'Zmiany', search: 'Szukaj w 4 grach…',
    allGames: 'Wszystkie', sources: 'Źródła', from: 'Z moda', onMap: 'Zobacz na mapie', community: 'Społeczność',
    notfound: 'Nie znaleziono wpisu', workshop: 'Steam Workshop', collection: 'Kolekcja EU5', home: 'Start',
    map: 'Mapa', entriesN: 'wpisów', readMore: 'Czytaj całość', more: 'Pokaż wszystko',
    fallbackNotice: (avail) => `Ten mod nie jest jeszcze przetłumaczony na ten język (dostępne: ${avail}). Wyświetlono tekst angielski.`,
    noresult: 'Brak wyników', loading: 'Ładowanie', filterAll: 'Filtruj…', browseAll: 'Zobacz wszystkie',
  },
  ru: {
    site: 'Вики модов Paradox от H2O', list: 'Индекс', random: 'Случайная', changelog: 'Обновления', search: 'Поиск по 4 играм…',
    allGames: 'Все', sources: 'Источники', from: 'Из мода', onMap: 'На карте', community: 'Сообщество',
    notfound: 'Статья не найдена', workshop: 'Steam Workshop', collection: 'Коллекция EU5', home: 'Главная',
    map: 'Карта', entriesN: 'статей', readMore: 'Читать полностью', more: 'Показать все',
    fallbackNotice: (avail) => `Этот мод пока не переведён на этот язык (доступно: ${avail}). Показан английский текст.`,
    noresult: 'Ничего не найдено', loading: 'Загрузка', filterAll: 'Фильтр…', browseAll: 'Смотреть все',
  },
  tr: {
    site: 'H2O Paradox Mod Vikisi', list: 'Dizin', random: 'Rastgele', changelog: 'Değişiklikler', search: '4 oyunda ara…',
    allGames: 'Tümü', sources: 'Kaynaklar', from: 'Mod', onMap: 'Haritada gör', community: 'Topluluk',
    notfound: 'Madde bulunamadı', workshop: 'Steam Atölye', collection: 'EU5 Koleksiyonu', home: 'Ana Sayfa',
    map: 'Harita', entriesN: 'madde', readMore: 'Tamamını oku', more: 'Tümünü göster',
    fallbackNotice: (avail) => `Bu mod henüz bu dile çevrilmedi (mevcut: ${avail}). İngilizce metin gösteriliyor.`,
    noresult: 'Sonuç bulunamadı', loading: 'Yükleniyor', filterAll: 'Filtrele…', browseAll: 'Tümünü gör',
  },
  ja: {
    site: 'H2O Paradox Mod Wiki', list: '索引', random: 'ランダム', changelog: '更新履歴', search: '4作品を横断検索…',
    allGames: 'すべて', sources: '出典', from: '収録MOD', onMap: '地図で見る', community: 'コミュニティ',
    notfound: '記事が見つかりません', workshop: 'Steam ワークショップ', collection: 'EU5 コレクション', home: 'ホーム',
    map: '地図', entriesN: '件', readMore: '全文を読む', more: 'すべて表示',
    fallbackNotice: (avail) => `このMODは現在この言語に未対応です（対応：${avail}）。英語本文を表示しています。`,
    noresult: '一致する記事がありません', loading: '読み込み中', filterAll: '絞り込み…', browseAll: '一覧を見る',
  },
  ko: {
    site: 'H2O 패러독스 모드 위키', list: '색인', random: '무작위', changelog: '변경 기록', search: '4개 게임 통합 검색…',
    allGames: '전체', sources: '참고 자료', from: '수록 모드', onMap: '지도에서 보기', community: '커뮤니티',
    notfound: '항목을 찾을 수 없습니다', workshop: 'Steam 창작마당', collection: 'EU5 모음집', home: '홈',
    map: '지도', entriesN: '항목', readMore: '전문 보기', more: '모두 보기',
    fallbackNotice: (avail) => `이 모드는 아직 해당 언어를 지원하지 않습니다(지원: ${avail}). 영문 본문을 표시합니다.`,
    noresult: '검색 결과 없음', loading: '불러오는 중', filterAll: '필터…', browseAll: '전체 보기',
  },
}

export function ui(lang) {
  return { ...UI.en, ...(UI[lang] || {}) }
}

export const KINDS = {
  // EU5
  location: { zh: '地块', en: 'Locations', fr: 'Lieux', de: 'Orte', es: 'Ubicaciones', pt: 'Locais', pl: 'Lokacje', ru: 'Локации', tr: 'Konumlar', ja: 'ロケーション', ko: '지역' },
  character: { zh: '人物', en: 'Characters', fr: 'Personnages', de: 'Charaktere', es: 'Personajes', pt: 'Personagens', pl: 'Postacie', ru: 'Персонажи', tr: 'Karakterler', ja: '人物', ko: '인물' },
  country: { zh: '国家', en: 'Countries', fr: 'Pays', de: 'Länder', es: 'Países', pt: 'Países', pl: 'Państwa', ru: 'Страны', tr: 'Ülkeler', ja: '国家', ko: '국가' },
  dynasty: { zh: '王朝', en: 'Dynasties', fr: 'Dynasties', de: 'Dynastien', es: 'Dinastías', pt: 'Dinastias', pl: 'Dynastie', ru: 'Династии', tr: 'Hanedanlar', ja: '王朝', ko: '왕조' },
  culture: { zh: '文化', en: 'Cultures', fr: 'Cultures', de: 'Kulturen', es: 'Culturas', pt: 'Culturas', pl: 'Kultury', ru: 'Культуры', tr: 'Kültürler', ja: '文化', ko: '문화' },
  culture_group: { zh: '文化组', en: 'Culture groups', fr: 'Groupes culturels', de: 'Kulturgruppen', es: 'Grupos culturales', pt: 'Grupos culturais', pl: 'Grupy kulturowe', ru: 'Культурные группы', tr: 'Kültür grupları', ja: '文化グループ', ko: '문화권' },
  language: { zh: '语言', en: 'Languages', fr: 'Langues', de: 'Sprachen', es: 'Idiomas', pt: 'Idiomas', pl: 'Języki', ru: 'Языки', tr: 'Diller', ja: '言語', ko: '언어' },
  language_family: { zh: '语族', en: 'Language families', fr: 'Familles linguistiques', de: 'Sprachfamilien', es: 'Familias lingüísticas', pt: 'Famílias linguísticas', pl: 'Rodziny językowe', ru: 'Языковые семьи', tr: 'Dil aileleri', ja: '語族', ko: '어족' },
  religion: { zh: '宗教', en: 'Religions', fr: 'Religions', de: 'Religionen', es: 'Religiones', pt: 'Religiões', pl: 'Religie', ru: 'Религии', tr: 'Dinler', ja: '宗教', ko: '종교' },
  religion_group: { zh: '宗教组', en: 'Religion groups', fr: 'Groupes religieux', de: 'Religionsgruppen', es: 'Grupos religiosos', pt: 'Grupos religiosos', pl: 'Grupy religijne', ru: 'Религиозные группы', tr: 'Din grupları', ja: '宗教グループ', ko: '종교권' },
  religious_school: { zh: '教派学派', en: 'Religious schools', fr: 'Écoles religieuses', de: 'Religiöse Schulen', es: 'Escuelas religiosas', pt: 'Escolas religiosas', pl: 'Szkoły religijne', ru: 'Религиозные школы', tr: 'Dinî ekoller', ja: '宗派・学派', ko: '종파' },
  religious_aspect: { zh: '宗教教义', en: 'Religious aspects', fr: 'Aspects religieux', de: 'Religiöse Aspekte', es: 'Aspectos religiosos', pt: 'Aspectos religiosos', pl: 'Aspekty religijne', ru: 'Религиозные аспекты', tr: 'Dinî öğretiler', ja: '教義', ko: '교리' },
  god: { zh: '神祇', en: 'Gods', fr: 'Dieux', de: 'Götter', es: 'Dioses', pt: 'Deuses', pl: 'Bóstwa', ru: 'Божества', tr: 'Tanrılar', ja: '神々', ko: '신격' },
  holy_site: { zh: '圣地', en: 'Holy sites', fr: 'Lieux saints', de: 'Heilige Stätten', es: 'Lugares sagrados', pt: 'Lugares sagrados', pl: 'Miejsca święte', ru: 'Святые места', tr: 'Kutsal yerler', ja: '聖地', ko: '성지' },
  chivalric_order: { zh: '骑士团', en: 'Chivalric orders', fr: 'Ordres chevaleresques', de: 'Ritterorden', es: 'Órdenes caballerescas', pt: 'Ordens de cavalaria', pl: 'Zakony rycerskie', ru: 'Рыцарские ордены', tr: 'Şövalye tarikatları', ja: '騎士団', ko: '기사단' },
  community: { zh: '社区贡献', en: 'Community', fr: 'Communauté', de: 'Community', es: 'Comunidad', pt: 'Comunidade', pl: 'Społeczność', ru: 'Сообщество', tr: 'Topluluk', ja: 'コミュニティ', ko: '커뮤니티' },
  // EU4
  province: { zh: '省份', en: 'Provinces', fr: 'Provinces', de: 'Provinzen', es: 'Provincias', pt: 'Províncias', pl: 'Prowincje', ru: 'Провинции', tr: 'Eyaletler', ja: 'プロヴィンス', ko: '프로빈스' },
  wonder: { zh: '伟大工程与奇观', en: 'Great Projects', fr: 'Grands projets', de: 'Großprojekte', es: 'Grandes proyectos', pt: 'Grandes projetos', pl: 'Wielkie projekty', ru: 'Великие проекты', tr: 'Büyük Projeler', ja: '大事業', ko: '위대한 기념물' },
  // CK3
  empire: { zh: '帝国', en: 'Empires', fr: 'Empires', de: 'Kaiserreiche', es: 'Imperios', pt: 'Impérios', pl: 'Cesarstwa', ru: 'Империи', tr: 'İmparatorluklar', ja: '帝国', ko: '제국' },
  titular_empire: { zh: '名义帝国', en: 'Titular empires', fr: 'Empires titulaires', de: 'Titularkaiserreiche', es: 'Imperios titulares', pl: 'Cesarstwa tytularne', ru: 'Титулярные империи', ja: '名目帝国', ko: '명목 제국' },
  kingdom: { zh: '王国', en: 'Kingdoms', fr: 'Royaumes', de: 'Königreiche', es: 'Reinos', pt: 'Reinos', pl: 'Królestwa', ru: 'Королевства', tr: 'Krallıklar', ja: '王国', ko: '왕국' },
  titular_kingdom: { zh: '名义王国', en: 'Titular kingdoms', fr: 'Royaumes titulaires', de: 'Titularkönigreiche', es: 'Reinos titulares', pl: 'Królestwa tytularne', ru: 'Титулярные королевства', ja: '名目王国', ko: '명목 왕국' },
  duchy: { zh: '公国', en: 'Duchies', fr: 'Duchés', de: 'Herzogtümer', es: 'Ducados', pt: 'Ducados', pl: 'Księstwa', ru: 'Герцогства', tr: 'Dükalıklar', ja: '公爵領', ko: '공작령' },
  titular_duchy: { zh: '名义公国', en: 'Titular duchies', fr: 'Duchés titulaires', de: 'Titularherzogtümer', es: 'Ducados titulares', pl: 'Księstwa tytularne', ru: 'Титулярные герцогства', ja: '名目公爵領', ko: '명목 공작령' },
  county: { zh: '伯爵领', en: 'Counties', fr: 'Comtés', de: 'Grafschaften', es: 'Condados', pt: 'Condados', pl: 'Hrabstwa', ru: 'Графства', tr: 'Kontluklar', ja: '伯爵領', ko: '백작령' },
  barony: { zh: '男爵领', en: 'Baronies', fr: 'Baronnies', de: 'Baronien', es: 'Baronías', pt: 'Baronias', pl: 'Baronie', ru: 'Баронства', tr: 'Baronluklar', ja: '男爵領', ko: '남작령' },
  house: { zh: '家族', en: 'Houses', fr: 'Maisons', de: 'Häuser', es: 'Casas', pt: 'Casas', pl: 'Rody', ru: 'Дома', tr: 'Haneler', ja: '家門', ko: '가문' },
  heritage: { zh: '文化传承', en: 'Heritages', fr: 'Héritages', de: 'Abstammungen', es: 'Herencias', pl: 'Dziedzictwa', ru: 'Наследия', ja: '系統', ko: '유산' },
  project: { zh: '伟大工程', en: 'Great Projects', fr: 'Grands projets', de: 'Großprojekte', es: 'Grandes proyectos', pl: 'Wielkie projekty', ru: 'Великие проекты', ja: '大事業', ko: '대규모 사업' },
  // Victoria 3
  region: { zh: '战略地区', en: 'Strategic regions', fr: 'Régions stratégiques', de: 'Strategische Regionen', es: 'Regiones estratégicas', pt: 'Regiões estratégicas', pl: 'Regiony strategiczne', ru: 'Стратегические регионы', tr: 'Stratejik bölgeler', ja: '戦略地域', ko: '전략 지역' },
  state: { zh: '州', en: 'States', fr: 'États', de: 'Staaten', es: 'Estados', pt: 'Estados', pl: 'Stany', ru: 'Области', tr: 'Eyaletler', ja: '州', ko: '주' },
  hub: { zh: '城市与枢纽', en: 'Cities & Hubs', fr: 'Villes et pôles', de: 'Städte & Knoten', es: 'Ciudades y núcleos', pt: 'Cidades e polos', pl: 'Miasta i węzły', ru: 'Города и узлы', tr: 'Şehirler', ja: '都市・拠点', ko: '도시 및 거점' },
  starting_country: { zh: '开局国家', en: 'Starting countries', fr: 'Pays initiaux', de: 'Startländer', es: 'Países iniciales', pt: 'Países iniciais', pl: 'Państwa początkowe', ru: 'Стартовые страны', tr: 'Başlangıç ülkeleri', ja: '初期国家', ko: '시작 국가' },
  formable_country: { zh: '可成立国家', en: 'Formable countries', fr: 'Pays formables', de: 'Gründbare Länder', es: 'Países formables', pt: 'Países formáveis', pl: 'Państwa do utworzenia', ru: 'Формируемые страны', tr: 'Kurulabilir ülkeler', ja: '建国可能国家', ko: '형성 가능 국가' },
  other_country: { zh: '其他国家', en: 'Other countries', fr: 'Autres pays', de: 'Weitere Länder', es: 'Otros países', pt: 'Outros países', pl: 'Inne państwa', ru: 'Прочие страны', tr: 'Diğer ülkeler', ja: 'その他の国家', ko: '기타 국가' },
  trait: { zh: '州特质', en: 'State traits', fr: 'Traits d’État', de: 'Staatseigenschaften', es: 'Rasgos estatales', pt: 'Traços de Estado', pl: 'Cechy stanów', ru: 'Особенности областей', tr: 'Eyalet özellikleri', ja: '州特性', ko: '주 특성' },
  company: { zh: '历史公司', en: 'Companies', fr: 'Compagnies', de: 'Unternehmen', es: 'Compañías', pt: 'Companhias', pl: 'Kompanie', ru: 'Компании', tr: 'Şirketler', ja: '企業', ko: '기업' },
  good: { zh: '特产与商品', en: 'Prestige goods', fr: 'Biens de prestige', de: 'Prestigegüter', es: 'Bienes de prestigio', pt: 'Bens de prestígio', pl: 'Towary prestiżowe', ru: 'Престижные товары', tr: 'Prestij malları', ja: '名産品', ko: '명품' },
  monument: { zh: '奇观建筑', en: 'Monuments', fr: 'Monuments', de: 'Monumente', es: 'Monumentos', pt: 'Monumentos', pl: 'Monumenty', ru: 'Монументы', tr: 'Anıtlar', ja: 'モニュメント', ko: '기념물' },
}

export const FIELDS = {
  id: { zh: '编号', en: 'ID' },
  category: { zh: '类型', en: 'Type' },
  owner: { zh: '1337 年归属', en: 'Owner (1337)' },
  owner_1444: { zh: '1444 年归属', en: 'Owner (1444)' },
  owner_1836: { zh: '1836 年归属', en: 'Owner (1836)' },
  culture: { zh: '文化', en: 'Culture' },
  religion: { zh: '宗教', en: 'Religion' },
  faith: { zh: '信仰', en: 'Faith' },
  life: { zh: '生卒', en: 'Life' },
  country: { zh: '国家', en: 'Country' },
  birth: { zh: '出生地', en: 'Birthplace' },
  dynasty: { zh: '王朝', en: 'Dynasty' },
  capital: { zh: '首府', en: 'Capital' },
  overlord: { zh: '宗主', en: 'Overlord' },
  liege: { zh: '上级法理', en: 'De jure liege' },
  holder_1066: { zh: '1066 年领主', en: 'Holder (1066)' },
  group: { zh: '所属', en: 'Group' },
  heritage: { zh: '文化传承', en: 'Heritage' },
  language: { zh: '语言', en: 'Language' },
  location: { zh: '位置', en: 'Location' },
  province: { zh: '所属省份', en: 'Province' },
  state: { zh: '所属州', en: 'State' },
  region: { zh: '战略地区', en: 'Strategic region' },
  type: { zh: '类型', en: 'Type' },
  home: { zh: '发源地', en: 'Home' },
  count: { zh: '1337 年地块数', en: 'Locations (1337)' },
  trade_goods: { zh: '商品', en: 'Trade goods' },
  development: { zh: '发展度', en: 'Development' },
  starting_tier: { zh: '初始等级', en: 'Starting tier' },
  arable_land: { zh: '可耕地', en: 'Arable land' },
  wikidata: { zh: 'Wikidata', en: 'Wikidata' },
}

export const RELS = {
  characters: { zh: '人物', en: 'Characters' },
  members: { zh: '成员', en: 'Members' },
  capital_of: { zh: '以此为首都的国家', en: 'Capital of' },
  holy_here: { zh: '这里的圣地', en: 'Holy sites here' },
  countries: { zh: '国家', en: 'Countries' },
  owned: { zh: '1337 年领有的地块', en: 'Locations held in 1337' },
  siblings: { zh: '同省其他地块', en: 'Other locations in this province' },
  neighbors: { zh: '相邻省份', en: 'Neighboring provinces' },
  wonders_here: { zh: '本省奇观', en: 'Great projects here' },
  sub_titles: { zh: '下辖法理领地', en: 'De jure vassal titles' },
  titles: { zh: '相关头衔', en: 'Titles held' },
  states: { zh: '包含州 / 相关州', en: 'States' },
  hubs: { zh: '州内城市与枢纽', en: 'Cities & hubs' },
  traits: { zh: '州特质', en: 'State traits' },
}

export const kindLabel = (k, lang) => KINDS[k]?.[lang] || KINDS[k]?.en || k
export const fieldLabel = (k, lang) => FIELDS[k]?.[lang] || FIELDS[k]?.en || k
export const relLabel = (k, lang) => RELS[k]?.[lang] || RELS[k]?.en || k
export const gameName = (g, lang) => GAMES[g]?.name?.[lang] || GAMES[g]?.name?.en || g
export const gameShort = (g, lang) => GAMES[g]?.short?.[lang] || GAMES[g]?.short?.en || g.toUpperCase()
export const modName = (id, lang) => MODS[id]?.[lang] || MODS[id]?.en || String(id)

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

export function fnv(s) {
  let h = 0x811c9dc5
  for (const b of new TextEncoder().encode(s)) h = Math.imul(h ^ b, 0x01000193) >>> 0
  return h
}

export function bucketOf(game, kind) {
  if (game === 'eu5') return kind === 'location' ? 'location' : kind === 'character' ? 'character' : 'other'
  return 'all'
}

export function entryKey(game, kind, id) {
  return (game === 'eu5' && (kind === 'location' || kind === 'character')) ? id : `${kind}:${id}`
}

export function entryPath(lang, game, kind, id) {
  const pref = GAMES[game]?.prefix || ''
  return `/${lang}/${pref}${kind}/${encodeURIComponent(id)}`
}

export function gameHomePath(lang, game) {
  const pref = GAMES[game]?.prefix || ''
  return `/${lang}/${pref}`
}

export function listPath(lang, game, kind) {
  const pref = GAMES[game]?.prefix || ''
  return `/${lang}/${pref}list/${kind}`
}

export function effectiveLang(game, lang) {
  return GAME_LANGS[game]?.includes(lang) ? lang : 'en'
}

// 渲染内嵌站内超链接 ⟪kind:id|surface⟫ -> <a class="wl" href="...">surface</a>
const LINK_RE = /⟪([a-z_]+):([^|⟫]+)\|([^⟫]+)⟫/g

export function renderRichText(text, lang, game) {
  let out = ''
  let last = 0
  for (const m of String(text || '').matchAll(LINK_RE)) {
    out += esc(text.slice(last, m.index))
    const [, kind, id, surface] = m
    out += `<a class="wl" href="${entryPath(lang, game, kind, id)}">${esc(surface)}</a>`
    last = m.index + m[0].length
  }
  out += esc(String(text || '').slice(last))
  return out
}

export function stripLinks(text) {
  return String(text || '').replace(LINK_RE, '$3')
}

export function markdownLinks(text, lang, game) {
  return String(text || '').replace(LINK_RE, (_, kind, id, surface) => `[${surface}](${SITE}${entryPath(lang, game, kind, id)})`)
}

export function paras(text) {
  return String(text || '').split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean)
}
