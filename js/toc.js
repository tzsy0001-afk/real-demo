// ====================================================
// 拾迹造游 ToC 游客端 - 主逻辑
// ====================================================

// ---- API Configuration ----
const API_BASE = 'http://localhost:8000';

async function fetchAPI(endpoint, data) {
  try {
    const res = await fetch(`${API_BASE}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    return json.data;
  } catch (e) {
    console.warn(`API call failed: ${endpoint}`, e);
    return null;
  }
}

async function fetchStory(nodeIdx) {
  const node = GAME_NODES[nodeIdx];
  const u = UNIVERSES[state.universe];
  const r = u.roles[state.role];
  return await fetchAPI('/api/ai/generate-story', {
    universe: state.universe,
    role: state.role,
    role_name: r?.name || '',
    role_desc: r?.slogan || '',
    spot_name: node.title,
    spot_desc: node.culturalCard || '',
    cultural_tags: node.tags || [],
    act_label: node.act,
    node_index: nodeIdx,
    total_nodes: GAME_NODES.length,
    story_theme: '消失的图纸'
  });
}

async function fetchPuzzle(nodeIdx, storyContext, culturalCard) {
  const node = GAME_NODES[nodeIdx];
  const u = UNIVERSES[state.universe];
  const r = u.roles[state.role];
  return await fetchAPI('/api/ai/generate-puzzle', {
    spot_name: node.title,
    spot_desc: node.culturalCard || '',
    cultural_tags: node.tags || [],
    act_label: node.act,
    story_context: storyContext || '',
    cultural_card: culturalCard || '',
    role_name: r?.name || '',
    puzzle_types: []
  });
}

// ---- Global State ----
let state = {
  venue: '南锣鼓巷 · 消失的图纸',
  universe: 'history',
  role: null,
  duration: '1h',
  mode: 'team',
  currentNode: 0,
  quizStep: 0,
  scores: {},
  photoAttempts: 0,
  collectedClues: [],   // 收集的线索（用于 deduction 类型）
};

// ---- Pre-generated Content Cache ----
let generatedNodes = [];  // 预生成的 5 个节点数据 [{story, puzzle}, ...]

const FIXED_PUZZLE_COUNT = 2; // 前 2 个节点使用固定谜题

async function pregenerateAll(onProgress) {
  generatedNodes = [];
  const total = GAME_NODES.length * 2; // 每个节点有 story + puzzle 两步
  let done = 0;

  // 前 FIXED_PUZZLE_COUNT 个节点使用固定数据
  for (let i = 0; i < FIXED_PUZZLE_COUNT; i++) {
    const node = GAME_NODES[i];
    generatedNodes[i] = {
      story: {
        narrative: node.narrative[state.role] || node.narrative.base || Object.values(node.narrative)[0],
        cultural_card: node.culturalCard,
        mood: ''
      },
      puzzle: normalizePuzzle(node.task)
    };
    done += 2;
    if (onProgress) onProgress(done, total, 'fixed', i);
  }

  // 后续节点并行 API 生成
  const apiNodes = GAME_NODES.slice(FIXED_PUZZLE_COUNT);
  const promises = apiNodes.map(async (node, offset) => {
    const i = offset + FIXED_PUZZLE_COUNT;

    // Phase 1: 生成故事
    const storyData = await fetchStory(i);
    const story = storyData || {
      narrative: node.narrative[state.role] || node.narrative.base || Object.values(node.narrative)[0],
      cultural_card: node.culturalCard,
      mood: ''
    };
    done++;
    if (onProgress) onProgress(done, total, 'story', i);

    // Phase 2: 用故事上下文生成谜题
    const puzzleData = await fetchPuzzle(i, story.narrative, story.cultural_card);
    const puzzle = puzzleData || node.task;
    done++;
    if (onProgress) onProgress(done, total, 'puzzle', i);

    return { idx: i, story, puzzle };
  });

  const results = await Promise.all(promises);
  results.forEach(r => { generatedNodes[r.idx] = { story: r.story, puzzle: r.puzzle }; });

  return generatedNodes;
}

// ---- Universe & Role Data ----
const UNIVERSES = {
  history: {
    name: '中国历史人物',
    questions: [
      {
        text: '如果能回到古代，你最想拥有哪种技能？',
        weight: 1.0,
        options: [
          { text: '吟诗作画，留名千古', key: 'literati' },
          { text: '行军布阵，保家卫国', key: 'general' },
          { text: '营造机关，建筑流传', key: 'architect' },
          { text: '断案推理，还原真相', key: 'detective' }
        ]
      },
      {
        text: '走在老北京胡同，最吸引你的是？',
        weight: 1.0,
        options: [
          { text: '精美的门楼砖雕', key: 'architect' },
          { text: '飘香的老字号小吃', key: 'literati' },
          { text: '隐藏的历史秘闻', key: 'detective' },
          { text: '老街坊的家长里短', key: 'literati' }
        ]
      },
      {
        text: '遇到一个上锁的古匣，你会怎么做？',
        weight: 1.5,
        options: [
          { text: '仔细寻找对应的钥匙', key: 'detective' },
          { text: '研究锁的榫卯结构', key: 'architect' },
          { text: '直接找工具撬开', key: 'general' },
          { text: '寻找守匣人问个明白', key: 'literati' }
        ]
      }
    ],
    roles: {
      architect: { name: '建筑守护者', subname: '梁思成', slogan: '"每一块砖，都有它的命运"', ability: '更容易发现建筑细节线索', emoji: '🏛', color: '#C05040' },
      detective: { name: '胡同侦探', subname: '包青天', slogan: '"真相藏于每一处细节之中"', ability: '更擅长发现隐藏线索与密文', emoji: '🔍', color: '#3D5F8A' },
      general: { name: '护城将领', subname: '戚继光', slogan: '"守护一城山河，护其千载传承"', ability: '体力加成，可解锁特殊路线', emoji: '⚔️', color: '#5D6A3A' },
      literati: { name: '胡同文人', subname: '纪晓岚', slogan: '"万般皆下品，唯有读书高"', ability: '更容易触发文化人文彩蛋', emoji: '📜', color: '#7A5C2A' }
    }
  },
  mbti: {
    name: 'MBTI性格宇宙',
    questions: [
      {
        text: '在陌生的胡同里迷路了，你的第一反应是？',
        weight: 1.0,
        options: [
          { text: '观察方位，推导出方向', key: 'NT' },
          { text: '找街坊问路，顺便聊天', key: 'NF' },
          { text: '立刻开手机地图规划路线', key: 'SJ' },
          { text: '觉得这是种浪漫，开始闲逛', key: 'SP' }
        ]
      },
      {
        text: '墙根下发现一张泛黄残页，你希望上面写着？',
        weight: 1.0,
        options: [
          { text: '一段凄美爱情故事', key: 'NF' },
          { text: '老北平精确的物价清单', key: 'SJ' },
          { text: '带暗号的加密地图', key: 'NT' },
          { text: '附近隐秘美食的位置', key: 'SP' }
        ]
      },
      {
        text: '结束探索后，你怎么记录这次旅行？',
        weight: 1.5,
        options: [
          { text: '按时间线整理所有照片', key: 'SJ' },
          { text: '发一张抓拍配随性感叹', key: 'SP' },
          { text: '脑海中复盘历史逻辑线索', key: 'NT' },
          { text: '写长文记录某个触动瞬间', key: 'NF' }
        ]
      }
    ],
    roles: {
      NT: { name: '战略家 (NT)', subname: '分析师家族', slogan: '"拨开迷雾，看见本质"', ability: '更擅长破解逻辑谜题', emoji: '🧠', color: '#3A5A7A' },
      NF: { name: '故事捕手 (NF)', subname: '外交官家族', slogan: '"感受胡同里的每一次心跳"', ability: '更容易触发人文历史彩蛋', emoji: '🌿', color: '#5A7A4A' },
      SJ: { name: '考据派 (SJ)', subname: '守护者家族', slogan: '"丈量历史的每一个细节"', ability: '能够获取最详尽的知识卡片', emoji: '📋', color: '#6A5A3A' },
      SP: { name: '街头漫游者 (SP)', subname: '探险家家族', slogan: '"永远期待下一个转角"', ability: '有概率解锁隐藏的小吃打卡点', emoji: '🎒', color: '#7A4A5A' }
    }
  }
};

// ---- Script Nodes (shared with ToB) ----
const GAME_NODES = [
  {
    id: 'node_001',
    title: '南锣鼓巷主街入口',
    lng: 116.403322,
    lat: 39.933876,
    act: '开场',
    actColor: '#FCEBE9',
    actTextColor: '#E06C61',
    tags: ['元代里坊', '胡同文化', '中轴线', '砖雕'],
    narrative: {
      base: '1930年，深秋。南锣鼓巷的青石板路上，一阵凉风拂过。这是北京保存最完整的元代里坊街区，一切的谜团都将从这里开始……',
      architect: '1930年，深秋。南锣鼓巷的青石板路上，一阵凉风拂过我的衣襟。作为梁先生最信任的学生，我知道这条路上每一块砖的来历……但今天，我来这里不是为了测量，而是为了寻找一份失踪的图纸。入口牌楼的砖雕在阳光下熠熠生辉，这里是调查的起点。',
      detective: '线索指向南锣鼓巷。我靠着多年断案的经验，一眼就看出这条街上的异常——行人的步伐、摊主的眼神，都在无声地说着什么……',
      general: '这南锣鼓巷本是兵家防御的辅路，我身为将领，对这里的地形了如指掌。750年的风霜没有摧垮它的骨架，今天，我也定能查清这里的异动。',
      literati: '顺天府的卷宗里，南锣鼓巷总是充满市井的烟火气。我摇着折扇踏入这元代里坊，且看这热闹的街衢之下，藏着什么不可告人的秘密。',
      NT: '在分析了所有可能的路线后，南锣鼓巷是最符合逻辑的调查起点。数据显示，此街道建于元大都时期……',
      NF: '踏入南锣鼓巷的那一刻，我感受到了一种难以言说的情绪共鸣。这里的每一块青石板，好像都在诉说着什么……',
      SJ: '我的笔记本里精确记录着：南锣鼓巷，全长786米，建于1267年。对比历史档案与现状，我相信能在这里找到最确凿的证据。',
      SP: '好香的炒肝味儿！一进南锣鼓巷，这热闹的氛围就让人兴奋。不过在那之前，得先把正事办了，看看这牌楼底下能翻出什么好玩的线索！'
    },
    culturalCard: '南锣鼓巷是北京唯一完整保存元代里坊制度的街区，全长786米，建于元大都同期（1267年），迄今已有750余年历史。与故宫同处北京中轴线东侧，是胡同文化的核心承载地。',
    task: {
      type: 'quiz',
      desc: '你注意到牌楼砖雕的缝隙里，有人用指甲划出了一组数字。仔细回忆刚才的叙述——南锣鼓巷建于哪一年？牌楼上的密码就是这个年份的数字逆序排列。',
      options: ['7621', '1276', '1672', '2167'],
      answer: 0,
      wrongReply: { architect: '"不是这个……你再想想，梁先生常说：看事情要倒过来看。"', NT: '"逆序排列，逻辑上只有一种可能。重新推演。"', NF: '"牌楼在悄悄告诉你答案呢，换个角度感受一下……"' },
      rightReply: { architect: '"7621——1267的逆序！你读懂了砖雕的语言。梁先生一定会为你骄傲。"', NT: '"确认：1267→7621。逆序加密，逻辑完美。继续推进。"', NF: '"对了……那个在牌楼上留下记号的人，一定也在期待有人能读懂它。"' }
    }
  },
  {
    id: 'node_002',
    title: '可园·清代四合院',
    lng: 116.402016,
    lat: 39.935123,
    act: '发展',
    actColor: '#EFF9F4',
    actTextColor: '#3A7057',
    tags: ['四合院', '中轴对称', '砖雕', '清代建筑'],
    narrative: {
      base: '线索指向了可园。这座清代四合院内，有一棵二百年的老槐树。门廊上的一处新鲜刮痕，引起了你的注意……',
      architect: '月洞门内，古朴的四合院迎面而来。作为建筑师，我比任何人都能感受到这里的美——从屋顶的正脊兽到门框的雀替，处处都是营造智慧。然而，我注意到门廊上有一处新鲜的刮痕，仿佛有人仓促取走了什么……',
      detective: '可园。清代文煜宅第的旧地。线索将我引到这里，那处新鲜刮痕说明有人最近来过……',
      general: '这可园看似文雅，防卫却颇有章法。门廊上的刮痕绝非风化所致，更像利器匆忙间留下的痕迹，看来有人在此脱逃。',
      literati: '"可园"二字取自"可以游，可以观"。文煜当年的风雅，如今只剩这斑驳的砖雕。不过，那门廊上不和谐的新鲜刮痕，真是大煞风景，必有蹊跷。',
      NT: '四合院的空间逻辑十分精妙——以院落为中心，实现了采光、通风与礼制的完美平衡。但我更关注那处异常的刮痕……',
      NF: '走进可园，那棵老槐树迎面而来。二百年的岁月，它见证了多少悲欢离合……',
      SJ: '按照清代建筑形制，这里的每一处砖雕都有固定的寓意。我仔细比对图谱，发现门廊处不仅有新鲜的破坏痕迹，更缺了关键的"福"字。',
      SP: '翻过这道月洞门，里面的院子真气派！我正到处乱看，一眼就瞥见门廊上有一道扎眼的新刮痕，这绝对是刚才有人跑路时不小心留下的！'
    },
    culturalCard: '四合院是中国传统居住建筑的代表形式，"四合"指东西南北四面房屋围合一个院落。北京四合院严格遵循礼制规范，中轴对称，长幼有序，反映了儒家的伦理秩序。',
    task: {
      type: 'quiz',
      desc: '门廊的砖雕本应按"福禄寿喜"四字对称排列，但"福"字被人取走了。四合院讲究中轴对称——"福"与"寿"分居中线两侧。现在你看到从左到右是：「禄 · ? · 寿 · 喜」。被取走的"福"字原本在哪个位置？',
      options: ['最左侧（禄之前）', '禄与寿之间（中线左侧）', '寿与喜之间', '最右侧（喜之后）'],
      answer: 1,
      wrongReply: { architect: '"不对……四合院的对称轴在正中间，你再想想门楼的布局。"', NT: '"根据对称原则重新推算——中线两侧各两个字。"', NF: '"你站在门廊前再看看，感觉一下那个空洞的位置……"' },
      rightReply: { architect: '"正是中线左侧！福与寿对称，禄与喜对称。你的建筑直觉很敏锐。"', NT: '"确认：中轴对称，福在左、禄在左次、寿在右次、喜在右。逻辑清晰。"', NF: '"那个空位……仿佛还在回响着曾经的福字。你找到了它的位置。"' }
    }
  },
  {
    id: 'node_003',
    title: '雨儿胡同',
    lng: 116.402500,
    lat: 39.936000,
    act: '转折',
    actColor: '#FFF8EC',
    actTextColor: '#92610A',
    tags: ['齐白石', '裱画铺', '水墨画', '胡同艺术'],
    narrative: {
      base: '顺着线索，你来到了雨儿胡同的一家老裱画铺。墙上挂着一幅未完成的水墨画，似乎暗藏玄机……',
      architect: '顺着线索，我来到了雨儿胡同。这里有一家老裱画铺——梁先生最常将测绘草稿送来裱装。墙上挂着一幅未完成的水墨画，画中隐约可见南锣鼓巷的轮廓，还有几行梁先生惯用的测绘符号……难道，图纸并没有被盗，而是被送来这里了？',
      detective: '追踪气味与痕迹，我摸到了雨儿胡同的这间裱画铺。案台上的浆糊还没干透，墙上的那幅半成品水墨画里，居然藏着细微的密码暗纹。',
      general: '雨儿胡同地势曲折，是个容易设伏的地方。这裱画铺看似普通，但那幅水墨画的留白处，分明画着极其隐蔽的城防暗号。',
      literati: '齐白石老先生曾居于雨儿胡同，这里常年墨香四溢。我端详着这裱画铺里的半幅残卷，笔锋走势出卖了作画者的急躁，显然画里藏着事。',
      NT: '分析裱画铺的位置关系，结合时间线……图纸很可能被一个熟人暂时保管在这里。',
      NF: '雨儿胡同里飘着淡淡的墨香。据说画家齐白石曾住在这里，在这条小巷里，艺术与生活从未分离……',
      SJ: '查阅过往记录，这家裱画铺的老板确与目标人物有过往来。墙上画作的装裱手法是典型的"苏裱"，但这绝非普通的风景画。',
      SP: '顺着墨香味我就溜达进了雨儿胡同。这家铺子里乱糟糟的，但我眼神好，一下就盯上了墙上那幅画，里面肯定藏着好玩的东西！'
    },
    culturalCard: '齐白石（1864-1957），湖南湘潭人，二十世纪中国画大师。他曾长居北京，在雨儿胡同一带生活多年，以画虾最为著名，其作品将民间艺术与文人画风格融为一体，独树一帜。',
    task: {
      type: 'photo',
      desc: '裱画铺老板说："这幅画里藏的暗号，得用老齐最拿手的东西来解。"根据文化卡中提到的线索——齐白石以画什么最为著名？拍一张胡同里与之相关的物件照片，作为破译暗号的"钥匙"。',
      hint: '想想齐白石最著名的画作主题——胡同的水缸、石雕、门环上有没有类似的纹样？',
      aiJudge: '请判断这张图是否包含与齐白石画虾主题相关的元素（如水中生物纹样、鱼虾石雕、水缸等）'
    }
  },
  {
    id: 'node_004',
    title: '帽儿胡同文博馆',
    lng: 116.401800,
    lat: 39.937200,
    act: '高潮',
    actColor: '#FEF2F2',
    actTextColor: '#991B1B',
    tags: ['末代皇后', '婉容', '抱鼓石', '清代皇室'],
    narrative: {
      base: '秦老胡同35号的大门紧闭。你发现门前的石墩上，留有一串奇怪的符号，这是解开最后谜题的关键……',
      architect: '秦老胡同35号，曾是清代内务府总管大臣索家的府邸。我蹲下身，仔细检查抱鼓石。在这个用于彰显门第的建筑构件上，我发现了一组熟悉的测绘标高数据！这是梁先生留下的暗号！',
      detective: '现场的每一个细节都是供词。秦老胡同35号门前看似平静，但我注意到了抱鼓石上不寻常的磨损，这绝不是岁月留下的，而是有人刻意留下的记号。',
      general: '这宅子大门紧闭，高墙耸立，颇有守御之势。门前的石墩上被人用极其隐秘的手法刻下了兵家记号，这是在指引我方向。',
      literati: '索家当年的煊赫已成过眼云烟。我轻抚门前那对抱鼓石，上面竟被人用小楷刻了几个隐秘的字符，真乃"草蛇灰线，伏脉千里"。',
      NT: '所有的逻辑线索最终汇聚在秦老胡同35号。石墩上的划痕深度和角度，符合我之前建立的嫌疑人行为模型。',
      NF: '站在这座深宅大院前，历史的厚重感扑面而来。门前的石墩静静伫立，我仿佛听到了它在低声告诉我最后的方向。',
      SJ: '根据档案，这曾是内务府总管大臣索家府邸。我拿着放大镜核对门前抱鼓石上的符号，与之前收集的线索完全吻合。',
      SP: '终于追到秦老胡同35号了！这大宅门关得死死的，进不去怎么办？等等，门墩上好像有人乱写乱画？太有意思了，让我来看看！'
    },
    culturalCard: '婉容（1906-1946），满洲镶黄旗人，末代皇帝溥仪的皇后，出生于帽儿胡同35号。她是中国历史上最后一位皇后，其命运折射了清朝覆灭的历史大变局。',
    task: {
      type: 'quiz',
      desc: '秦老胡同35号门前的抱鼓石上刻着一串暗号：「索 · 婉 · 何 · 胡」。这是四个姓氏与胡同名的配对线索。你知道"婉"字对应的胡同名是哪条吗？',
      options: ['菊儿胡同（菊→鞠）', '帽儿胡同（婉容出生地）', '雨儿胡同（雨→语）', '黑芝麻胡同（黑→何）'],
      answer: 1,
      wrongReply: { architect: '"你忘了帽儿胡同35号的门牌？婉容就是在那里出生的。"', NT: '"数据匹配错误。检索条件：婉容→胡同→帽儿胡同。重试。"', NF: '"那个名字……婉容，你不觉得和这条胡同有着某种宿命般的联系吗？"' },
      rightReply: { architect: '"正是帽儿胡同！婉容——帽儿胡同35号是她的出生地。你已经接近真相了。"', NT: '"暗号破译成功：婉→婉容→帽儿胡同35号。所有线索汇聚于最终节点。"', NF: '"对了……婉容，那个在这条胡同里长大的小女孩。暗号把她和这片土地连在了一起。"' }
    }
  },
  {
    id: 'node_005',
    title: '菊儿胡同23号院',
    lng: 116.403600,
    lat: 39.938500,
    act: '结局',
    actColor: '#F3F4F6',
    actTextColor: '#374151',
    tags: ['吴良镛', '有机更新', '联合国人居奖', '城市更新'],
    narrative: {
      base: '终于，所有的线索在黑芝麻胡同13号交汇。推开那扇虚掩的木门，真相终于大白……',
      architect: '黑芝麻胡同13号。我推开院门，一眼就看到了石桌上那卷熟悉的图纸。原来，梁先生是为了保护这份珍贵的测绘手稿不被破坏，才把它悄悄转移到了这个最信任的老友家中。每一栋老建筑，都需要我们用心去守护。',
      detective: '所有的谎言都在这里终结。黑芝麻胡同13号，我推开门，看到了石桌上的目标。真正的"小偷"并非外人，而是一场为了保护文物的精心布局。案子破了，真相大白。',
      general: '拔出腰间佩剑，我一把推开黑芝麻胡同13号的门。没有埋伏，只有石桌上完好无损的目标。这场保护国宝的无声战役，我们赢了！',
      literati: '黑芝麻胡同13号，清风徐来。石桌上的卷宗安然无恙，原来这只是一场考验。我笑着摇开折扇，这胡同里的故事，又够我写上好几回了。',
      NT: '经过严密的逻辑推演，黑芝麻胡同13号是唯一的可能性。推开门，物品完好无损。这是一个为了保护而设置的逻辑死角，非常完美的计划。',
      NF: '当我踏入黑芝麻胡同13号的院子时，内心的紧张瞬间化为感动。石桌上静静躺着我们要找的东西。这里没有恶意，只有一份深沉的守护之情……',
      SJ: '核对地址无误。黑芝麻胡同13号。一切证据形成闭环，任务物品完好保存在石桌上。本次调查所有流程均符合逻辑，圆满结束。',
      SP: '终于到了最后一关！我一脚踹…哦不，轻轻推开黑芝麻胡同13号的门。哇！东西好端端地放在桌上呢。太刺激了，这趟胡同大冒险简直完美，等下必须去吃顿好的庆祝一下！'
    },
    culturalCard: '吴良镛（1922-2023），著名建筑学家，清华大学教授。主持菊儿胡同改造工程，提出"有机更新"理论——在保护历史风貌的同时改善居住条件。该项目荣获1992年联合国人居奖。',
    task: {
      type: 'quiz',
      desc: '站在23号院前，你看到墙上有一段铭文："旧城改造不是推倒重来，而是在___中延续生命。"——这是建筑学家吴良镛的名言。空缺处应该填什么？',
      options: ['大拆大建', '有机更新', '修旧如旧', '原地重建'],
      answer: 1,
      wrongReply: { architect: '"吴先生的理念不是简单的修或建——是一种让老建筑活过来的方式。"', NT: '"逻辑提示：关键词是延续生命，不是保持不变，也不是彻底改变。"', NF: '"你感受一下这棵老槐树……它不是被保护成标本，而是一直活着、生长着。这就是答案。"' },
      rightReply: { architect: '"有机更新！吴良镛先生的核心理念——在保护中更新，在更新中延续。就像梁先生守护的那些老建筑一样。你，也是守护者之一。"', NT: '"确认：有机更新——既非全盘保留，亦非推倒重建，而是在动态平衡中延续。最优解。"', NF: '"有机更新……就像生命本身。每一代人都在这里留下痕迹，胡同因此而鲜活。你今天也留下了属于你的故事。"' }
    }
  }
];

const BADGES_DATA = [
  { id: 'b1', name: '胡同记忆守护者', emoji: '🏛', color: '#FCEBE9', locked: false, venue: '南锣鼓巷', date: '2026-03-26' },
  { id: 'b2', name: '烟袋斜街探访者', emoji: '🏮', color: '#FEF3C7', locked: false, venue: '烟袋斜街', date: '2026-03-10' },
  { id: 'b3', name: '胡同美食侦探', emoji: '🍜', color: '#F7F5F0', locked: true, venue: '?', date: '' },
  { id: 'b4', name: '四合院设计师', emoji: '🏠', color: '#F7F5F0', locked: true, venue: '?', date: '' },
  { id: 'b5', name: '什刹海观星者', emoji: '⭐', color: '#F7F5F0', locked: true, venue: '?', date: '' },
  { id: 'b6', name: '历史人物魂穿者', emoji: '👻', color: '#F7F5F0', locked: true, venue: '?', date: '' },
  { id: 'b7', name: 'MBTI先行者', emoji: '🧠', color: '#F7F5F0', locked: true, venue: '?', date: '' },
  { id: 'b8', name: '胡同全探达人', emoji: '🗺', color: '#F7F5F0', locked: true, venue: '?', date: '' },
];

const HISTORY_DATA = [
  { scriptName: '消失的图纸', venue: '南锣鼓巷', role: '建筑守护者 (梁思成)', roleEmoji: '🏛', duration: '82分钟', date: '2026-03-26', status: 'completed' },
  { scriptName: '烟袋斜街初探', venue: '烟袋斜街', role: '胡同文人 (纪晓岚)', roleEmoji: '📜', duration: '55分钟', date: '2026-03-10', status: 'completed' }
];

// ====================================================
// Navigation
// ====================================================
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const screen = document.getElementById(id);
  if (screen) screen.classList.add('active');
  // init specific screens
  if (id === 's-profile') initProfile();
}

// ====================================================
// Toast
// ====================================================
function showToast(msg, icon = '✅', duration = 2500) {
  const el = document.getElementById('toast');
  document.getElementById('toastMsg').textContent = msg;
  document.getElementById('toastIcon').textContent = icon;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), duration);
}

// ====================================================
// Login
// ====================================================
function doLogin() {
  const u = document.getElementById('loginUser').value;
  const p = document.getElementById('loginPass').value;
  if (!u || !p) { showToast('请填写账号和密码', '⚠️'); return; }
  if (u !== 'user' || p !== 'user123') { showToast('账号或密码错误', '❌'); return; }
  showScreen('s-home');
  showToast('欢迎回来，探索者 👋');
}

function goToAdmin() {
  showToast('请在浏览器中打开 ../shiji-admin/index.html', 'ℹ️', 3000);
}

function doLogout() {
  hideSettings();
  showScreen('s-login');
}

// ====================================================
// Home
// ====================================================
function onSearch(val) {
  const results = document.getElementById('searchResults');
  const content = document.getElementById('homeContent');
  const preview = document.getElementById('searchPreview');
  if (val.length > 0) {
    results.classList.remove('hidden');
    content.classList.add('hidden');
    if (preview) preview.textContent = `搜索"${val}"`;
  } else {
    results.classList.add('hidden');
    content.classList.remove('hidden');
  }
}

function onSearchKey(e) {
  if (e.key === 'Enter') {
    const val = e.target.value.trim();
    if (val) {
      enterVenue(val);
    }
  }
}

function simulateScan() {
  showToast('模拟扫码：识别到「南锣鼓巷」', '📷', 2000);
  setTimeout(() => enterVenue('南锣鼓巷 · 消失的图纸'), 1500);
}

function enterVenue(venueName) {
  state.venue = venueName;
  document.getElementById('currentScriptName').textContent = venueName;
  showScreen('s-universe');
}

// ====================================================
// Universe Selection
// ====================================================
function selectUniverse(id) {
  state.universe = id;
  document.getElementById('universe-history').classList.toggle('selected', id === 'history');
  document.getElementById('universe-mbti').classList.toggle('selected', id === 'mbti');
}

function goToTest() {
  state.quizStep = 0;
  state.scores = {};
  showScreen('s-quiz');
  renderQuizStep();
}

// ====================================================
// Quiz
// ====================================================
function renderQuizStep() {
  const u = UNIVERSES[state.universe];
  const q = u.questions[state.quizStep];
  const total = u.questions.length;

  document.getElementById('quizCounter').textContent = `${state.quizStep + 1} / ${total}`;
  document.getElementById('quizLabel').textContent = `Q${state.quizStep + 1} · ${state.quizStep === total - 1 ? '⚡ 决胜题（1.5分）' : '请选择'}`;
  document.getElementById('quizQuestion').textContent = q.text;

  // Dots
  const dotsEl = document.getElementById('quizDots');
  dotsEl.innerHTML = Array.from({ length: total }, (_, i) =>
    `<div class="dot ${i === state.quizStep ? 'active' : i < state.quizStep ? '' : ''}${i < state.quizStep ? ' dot-done' : ''}"></div>`
  ).join('');

  // Options
  const optEl = document.getElementById('quizOptions');
  optEl.innerHTML = '';
  q.options.forEach((opt, i) => {
    const btn = document.createElement('button');
    btn.className = 'option-btn fade-in';
    btn.style.animationDelay = `${i * 0.06}s`;
    btn.textContent = opt.text;
    btn.onclick = () => selectQuizOption(opt.key, q.weight);
    optEl.appendChild(btn);
  });

  if (state.quizStep === total - 1) {
    document.getElementById('quizTip').textContent = '⚡ 最后一题，权重1.5倍！';
  }
}

function selectQuizOption(key, weight) {
  state.scores[key] = (state.scores[key] || 0) + weight;
  const u = UNIVERSES[state.universe];
  state.quizStep++;
  if (state.quizStep < u.questions.length) {
    renderQuizStep();
  } else {
    // Calculate result
    calcRole();
  }
}

function calcRole() {
  // Sort by score descending
  const sorted = Object.entries(state.scores).sort((a, b) => b[1] - a[1]);
  let winner = sorted[0][0];

  // Tie-break: assign rarest role
  if (sorted.length > 1 && sorted[0][1] === sorted[1][1]) {
    winner = sorted[0][0]; // first listed wins (by priority)
    showToast('你的性格太独特了！唤醒了稀有隐藏人格 ✨', '🌟', 3000);
  }

  state.role = winner;
  showRoleUnlock();
}

// ====================================================
// Role Unlock
// ====================================================
function showRoleUnlock() {
  const u = UNIVERSES[state.universe];
  const role = u.roles[state.role];
  if (!role) { state.role = Object.keys(u.roles)[0]; }
  const r = u.roles[state.role];

  document.getElementById('roleUniverseLabel').textContent = u.name + ' 宇宙';
  document.getElementById('roleEmoji').textContent = r.emoji;
  document.getElementById('roleName').textContent = r.name;
  document.getElementById('roleSubname').textContent = r.subname;
  document.getElementById('roleSlogan').textContent = r.slogan;
  document.getElementById('roleAbility').textContent = r.ability;

  const card = document.getElementById('roleCard');
  card.style.borderColor = `rgba(${hexToRgb(r.color)}, 0.5)`;

  showScreen('s-role');
}

// ====================================================
// Params
// ====================================================
function goToParams() {
  const btn = document.getElementById('paramsBtn');
  const loading = document.getElementById('paramsLoading');
  if (btn) btn.style.display = 'block';
  if (loading) loading.classList.add('hidden');
  showScreen('s-params');
}

function selectDuration(d) {
  state.duration = d;
  ['1h', '2h'].forEach(v => {
    const btn = document.getElementById('dur-' + v);
    btn.classList.toggle('selected', v === d);
    btn.style.fontWeight = v === d ? '700' : '500';
  });
}

function selectMode(m) {
  state.mode = m;
  ['solo', 'team'].forEach(v => {
    const btn = document.getElementById('mode-' + v);
    btn.classList.toggle('selected', v === m);
  });
}

const STORY_TIPS = [
  '正在为你的角色编织专属剧情…',
  '调用南锣鼓巷历史语料库…',
  '生成第1幕故事…',
  '生成第2幕故事…',
  '生成第3幕故事…',
  '生成第4幕故事…',
  '生成第5幕故事…',
  '根据景点特色设计谜题…',
  '融合剧情生成互动任务…',
  '即将进入沉浸体验…'
];

function confirmParams() {
  const btn = document.getElementById('paramsBtn');
  const loading = document.getElementById('paramsLoading');
  const tipEl = document.getElementById('paramsLoadingTip');
  btn.style.display = 'none';
  loading.classList.remove('hidden');

  // 启动预生成
  const progressBar = document.getElementById('pregenProgressBar');
  pregenerateAll((done, total, phase, nodeIdx) => {
    const pct = Math.round(done / total * 100);
    if (progressBar) progressBar.style.width = pct + '%';
    const tipIdx = Math.min(Math.floor(done / total * STORY_TIPS.length), STORY_TIPS.length - 1);
    tipEl.textContent = STORY_TIPS[tipIdx];
  }).then(() => {
    tipEl.textContent = '全部就绪！正在进入…';
    setTimeout(() => startGameplay(), 600);
  }).catch(err => {
    console.warn('Pregeneration error:', err);
    tipEl.textContent = '生成完成，正在进入…';
    setTimeout(() => startGameplay(), 600);
  });
}

// ====================================================
// Gameplay
// ====================================================
let amapInstance = null;
let amapPolyline = null;
let amapMarkers = [];
let amapWalking = null;
// 缓存步行路线的坐标点，避免重复请求。格式：'lng1,lat1-lng2,lat2' => [LngLat, LngLat...]
const walkingPathCache = {};

function initAMap() {
  if (amapInstance) return; // 单例，避免重复初始化

  // 初始化高德地图
  amapInstance = new AMap.Map('amapContainer', {
    zoom: 17, // 缩放级别，南锣鼓巷区域适合17
    center: [116.402500, 39.936000], // 默认中心点（雨儿胡同附近）
    mapStyle: 'amap://styles/dark', // 使用高德内置的暗色主题
    features: ['bg', 'road', 'building', 'point'], // 隐藏一些不必要的图层
    dragEnable: true,
    zoomEnable: true,
    scrollWheel: true, // 允许滚轮缩放
    doubleClickZoom: true, // 允许双击缩放
    touchZoom: true // 允许双指缩放
  });

  // 添加缩放控件
  amapInstance.addControl(new AMap.ToolBar({
    position: 'RB', // 右下角
    offset: [16, 80], // 偏移量，避免被底部 UI 遮挡
    liteStyle: true // 简约模式
  }));

  // 添加定位控件（GPS小蓝点）
  const geolocation = new AMap.Geolocation({
    enableHighAccuracy: true, // 是否使用高精度定位，默认:true
    timeout: 10000,           // 超过10秒后停止定位，默认：无穷大
    position: 'RB',           // 定位按钮的停靠位置
    offset: [16, 130],        // 定位按钮与边界的偏移量
    zoomToAccuracy: true,     // 定位成功后是否自动调整地图视野到定位点
    showButton: true,         // 是否显示定位按钮
    buttonPosition: 'RB',
    showCircle: false,        // 不显示定位精度的圆圈（保持UI简洁）
    markerOptions: {
      icon: new AMap.Icon({
        image: 'https://a.amap.com/jsapi_demos/static/demo-center/icons/poi-marker-default.png',
        imageSize: new AMap.Size(20, 30)
      })
    }
  });
  amapInstance.addControl(geolocation);

  // 初始化步行路线规划插件
  amapWalking = new AMap.Walking({
    map: null, // 不使用默认的绘制方案，我们自己画带箭头的实线
    panel: null,
    hideMarkers: true // 隐藏默认的起点终点图标
  });
}

function startGameplay() {
  state.currentNode = 0;
  state.photoAttempts = 0;

  showScreen('s-game');
  initAMap(); // 初始化真实地图
  buildMapSpots();
  loadNode(0);

  // Update role in HUD
  const u = UNIVERSES[state.universe];
  const r = u.roles[state.role];
  if (r) {
    document.getElementById('roleAvatarSmall').textContent = r.emoji;
    document.getElementById('roleNameSmall').textContent = r.subname || r.name;
  }
}

function buildMapSpots() {
  if (!amapInstance) return;

  // 清除旧的 Marker 和连线
  amapInstance.remove(amapMarkers);
  if (amapPolyline) amapInstance.remove(amapPolyline);
  amapMarkers = [];

  const rawCoords = [];

  GAME_NODES.forEach((node, i) => {
    const isActive = i === state.currentNode;
    const isDone = i < state.currentNode;
    const isVisible = i <= state.currentNode; // 只有当前及之前的节点可见连线

    // 收集原始坐标用于后续规划路线
    if (isVisible) {
      rawCoords.push(new AMap.LngLat(node.lng, node.lat));
    }

    // 自定义 Marker UI
    const markerContent = document.createElement('div');
    markerContent.className = 'custom-amap-marker';
    markerContent.style.cssText = `
      width: ${isActive ? '28px' : '18px'};
      height: ${isActive ? '28px' : '18px'};
      background-color: ${isDone ? '#8BA082' : isActive ? '#E06C61' : '#5D4E3C'};
      border: ${isActive ? '3px solid #fff' : '2px solid transparent'};
      border-radius: 50%;
      color: #fff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: ${isActive ? '12px' : '10px'};
      font-weight: bold;
      box-shadow: 0 4px 8px rgba(0,0,0,0.5);
      cursor: pointer;
      position: relative;
    `;
    markerContent.textContent = isDone ? '✓' : (i + 1);

    // 如果是当前节点，增加一个悬浮标签
    if (isActive) {
      const label = document.createElement('div');
      label.style.cssText = `
        position: absolute;
        top: -24px;
        white-space: nowrap;
        color: #E06C61;
        font-size: 10px;
        font-weight: bold;
        text-shadow: 0 1px 2px rgba(0,0,0,0.8);
      `;
      label.textContent = node.title.substring(0, 6);
      markerContent.appendChild(label);
    }

    // 创建 Marker
    const marker = new AMap.Marker({
      position: new AMap.LngLat(node.lng, node.lat),
      content: markerContent,
      offset: new AMap.Pixel(isActive ? -14 : -9, isActive ? -14 : -9),
      zIndex: isActive ? 100 : 50
    });

    // 绑定点击事件：可以回看之前的节点
    marker.on('click', () => {
      if (i <= state.currentNode) {
        loadNode(i);
        amapInstance.setCenter(new AMap.LngLat(node.lng, node.lat)); // 点击后视角居中
      }
    });

    amapMarkers.push(marker);
  });

  // 批量添加到地图
  amapInstance.add(amapMarkers);

  // 绘制已走过的路径连线（请求高德步行路线）
  if (rawCoords.length > 1) {
    drawWalkingRoutes(rawCoords);
  }

  // 自动将地图视角移动到当前进度节点
  const currentNode = GAME_NODES[state.currentNode];
  if (currentNode) {
    amapInstance.setCenter(new AMap.LngLat(currentNode.lng, currentNode.lat));
  }

  // Update progress bar
  const pct = ((state.currentNode + 1) / GAME_NODES.length) * 100;
  document.getElementById('progressBar').style.width = pct + '%';
  document.getElementById('progressText').textContent = `${state.currentNode + 1} / ${GAME_NODES.length}`;
}

async function drawWalkingRoutes(rawCoords) {
  // 最终的完整经纬度数组
  let fullPath = [];

  for (let i = 0; i < rawCoords.length - 1; i++) {
    const start = rawCoords[i];
    const end = rawCoords[i + 1];
    const cacheKey = `${start.lng},${start.lat}-${end.lng},${end.lat}`;

    // 如果有缓存，直接用缓存
    if (walkingPathCache[cacheKey]) {
      fullPath = fullPath.concat(walkingPathCache[cacheKey]);
    } else {
      // 没缓存，发起请求，并使用 Promise 等待结果
      try {
        const routeData = await requestWalkingRoute(start, end);
        walkingPathCache[cacheKey] = routeData;
        fullPath = fullPath.concat(routeData);
      } catch (err) {
        console.warn('高德路线规划失败，降级使用直线:', err);
        // 如果请求失败（比如网络不好），降级画一条直线
        walkingPathCache[cacheKey] = [start, end];
        fullPath = fullPath.concat([start, end]);
      }
    }
  }

  // 如果已有连线，先清除
  if (amapPolyline) amapInstance.remove(amapPolyline);

  // 用获取到的完整路径数组渲染折线
  amapPolyline = new AMap.Polyline({
    path: fullPath,
    isOutline: true,
    outlineColor: '#fff', // 白色描边
    borderWeight: 2,
    strokeColor: "#E06C61",
    strokeOpacity: 0.9,
    strokeWeight: 6, // 稍微加粗以容纳箭头
    strokeStyle: "solid", // 改为实线
    showDir: true, // 显示白色导航箭头
    dirColor: '#ffffff', // 箭头颜色
    lineJoin: 'round',
    lineCap: 'round',
    zIndex: 40
  });
  amapInstance.add(amapPolyline);
}

function requestWalkingRoute(start, end) {
  return new Promise((resolve, reject) => {
    if (!amapWalking) return reject('No amapWalking instance');

    amapWalking.search(start, end, (status, result) => {
      if (status === 'complete' && result.routes && result.routes.length > 0) {
        const path = [];
        const route = result.routes[0];
        // 遍历所有路段的每一步
        route.steps.forEach(step => {
          step.path.forEach(lnglat => {
            path.push(lnglat);
          });
        });
        resolve(path);
      } else {
        reject(result);
      }
    });
  });
}

function loadNode(idx) {
  state.currentNode = idx;
  const node = GAME_NODES[idx];
  const u = UNIVERSES[state.universe];
  const r = u.roles[state.role];

  // Act badge
  const actBadge = document.getElementById('nodeActBadge');
  actBadge.textContent = node.act;
  actBadge.style.background = node.actColor;
  actBadge.style.color = node.actTextColor;
  document.getElementById('nodeTitle').textContent = node.title;

  // Reset
  document.getElementById('culturalCard').classList.add('hidden');
  document.getElementById('taskArea').classList.add('hidden');
  document.getElementById('reactionBox').classList.add('hidden');

  // Start async generation
  loadNodeAsync(idx, node, u, r);
}

async function loadNodeAsync(idx, node, u, r) {
  const narrativeBox = document.getElementById('narrativeBox');

  // 从预生成缓存读取数据
  const cached = generatedNodes[idx];
  let narrative, culturalCardText, puzzleData;

  if (cached) {
    narrative = cached.story.narrative;
    culturalCardText = cached.story.cultural_card;
    puzzleData = cached.puzzle;
  } else {
    // 降级：使用本地数据
    narrative = node.narrative[state.role] || node.narrative.base || Object.values(node.narrative)[0];
    culturalCardText = node.culturalCard;
    puzzleData = null;
  }

  // 直接展示叙事（数据已预生成，无需等待）
  narrativeBox.innerHTML = '';
  typewriterText(narrativeBox, narrative, 25, () => {
    setTimeout(() => {
      const cc = document.getElementById('culturalCard');
      cc.classList.remove('hidden');
      document.getElementById('culturalText').textContent = culturalCardText;
      cc.style.animation = 'slideUp 0.5s ease forwards';

      setTimeout(() => {
        if (puzzleData && puzzleData.type) {
          const normalized = normalizePuzzle(puzzleData);
          renderGeneratedPuzzle(normalized, r);
        } else {
          renderTask(node, r);
        }
      }, 600);
    }, 500);
  });
}

function showGenAnimation(container, text) {
  container.innerHTML = `
    <div class="gen-animation" style="text-align:center;padding:32px 16px;">
      <div style="display:inline-flex;gap:4px;margin-bottom:16px;">
        <span class="gen-dot" style="width:8px;height:8px;border-radius:50%;background:#E06C61;animation:genBounce 1.2s ease-in-out infinite;"></span>
        <span class="gen-dot" style="width:8px;height:8px;border-radius:50%;background:#E06C61;animation:genBounce 1.2s ease-in-out 0.2s infinite;"></span>
        <span class="gen-dot" style="width:8px;height:8px;border-radius:50%;background:#E06C61;animation:genBounce 1.2s ease-in-out 0.4s infinite;"></span>
      </div>
      <p style="font-size:13px;color:#8C857B;font-weight:600;">${text}…</p>
    </div>
  `;
  container.classList.remove('hidden');
  container.style.animation = 'fadeIn 0.3s ease forwards';
}

function typewriterText(el, text, speed, onDone) {
  el.innerHTML = '';
  const lines = text.split('\n');
  let lineIdx = 0, charIdx = 0;

  const cursor = document.createElement('span');
  cursor.style.cssText = 'display:inline;color:#E06C61;animation:pulse 0.8s step-end infinite;';
  cursor.textContent = '▌';

  function tick() {
    if (!cursor.parentNode) return;
    if (lineIdx >= lines.length) {
      cursor.remove();
      if (onDone) onDone();
      return;
    }
    const line = lines[lineIdx];
    if (charIdx < line.length) {
      const char = document.createTextNode(line[charIdx]);
      el.insertBefore(char, cursor);
      charIdx++;
      setTimeout(tick, speed);
    } else {
      el.insertBefore(document.createElement('br'), cursor);
      lineIdx++;
      charIdx = 0;
      setTimeout(tick, speed * 2);
    }
  }

  el.appendChild(cursor);
  tick();
}

function renderTask(node, role) {
  const taskArea = document.getElementById('taskArea');
  const taskContent = document.getElementById('taskContent');
  taskArea.classList.remove('hidden');
  taskArea.style.animation = 'slideUp 0.4s ease forwards';

  if (node.task.type === 'quiz') {
    document.getElementById('taskIcon').textContent = '❓';
    document.getElementById('taskTypeLabel').textContent = '历史之谜';
    document.getElementById('taskDesc').textContent = node.task.desc;
    taskContent.innerHTML = node.task.options.map((opt, i) =>
      `<button class="option-btn mb-2 fade-in" style="animation-delay:${i * 0.07}s" onclick="answerQuiz(${i})">${String.fromCharCode(65+i)}. ${opt}</button>`
    ).join('');

  } else if (node.task.type === 'observe') {
    document.getElementById('taskIcon').textContent = '👁';
    document.getElementById('taskTypeLabel').textContent = '细节发现';
    document.getElementById('taskDesc').textContent = node.task.desc;
    taskContent.innerHTML = `
      <div class="rounded-2xl p-4 text-center" style="background:linear-gradient(135deg,#F7F5F0,#EDE9E0);border:2px dashed #D4CFC8;">
        <p class="text-2xl mb-3">🔍</p>
        <p class="text-xs text-ink-muted mb-4">找到后点击下方按钮</p>
        <button onclick="confirmObserve()" class="btn-primary">${node.task.confirmText}</button>
      </div>
    `;

  } else if (node.task.type === 'photo') {
    document.getElementById('taskIcon').textContent = '📷';
    document.getElementById('taskTypeLabel').textContent = '实景取证';
    document.getElementById('taskDesc').textContent = node.task.desc;
    taskContent.innerHTML = `
      <div class="space-y-3">
        <div class="rounded-2xl p-3 text-xs leading-relaxed" style="background:#EEF3F6;color:#3D5F6A;">
          💡 提示：${node.task.hint}
        </div>
        <div id="photoPreview" class="rounded-2xl overflow-hidden hidden">
          <div class="w-full h-40 flex items-center justify-center text-4xl" style="background:#F7F5F0;" id="photoImg">📷</div>
        </div>
        <button onclick="triggerPhoto()" id="photoBtn" class="btn-primary">📷 拍照上传</button>
        <p class="text-center text-xs text-ink-muted" id="photoAttemptHint"></p>
      </div>
    `;
  }
}

// ---- Render AI-Generated Puzzle ----
let currentPuzzle = null; // 存储当前生成的谜题数据，供交互函数使用

// 统一本地 task 和 API 返回的谜题数据格式
function normalizePuzzle(raw) {
  if (raw.data) return raw; // API 返回的，已有 data 层

  // 本地 task 对象，包装成统一格式
  const normalized = { type: raw.type, desc: raw.desc, data: {}, wrongReply: raw.wrongReply, rightReply: raw.rightReply };

  switch (raw.type) {
    case 'quiz':
      normalized.data = { options: raw.options, answer_index: raw.answer };
      break;
    case 'riddle':
      normalized.data = { riddle_text: raw.desc, options: raw.options, answer_index: raw.answer };
      break;
    case 'cipher':
      normalized.data = { cipher_table: raw.cipher_table, cipher_text: raw.cipher_text, answer: raw.answer };
      break;
    case 'sequence':
      normalized.data = { items: raw.items, correct_order: raw.correct_order };
      break;
    case 'spotlight':
      normalized.data = { scene_text: raw.scene_text, hidden_word: raw.hidden_word, hint: raw.hint };
      break;
    case 'deduction':
      normalized.data = { clues: raw.clues, answer: raw.answer, accept_keywords: raw.accept_keywords };
      break;
    case 'observe':
      normalized.type = 'observe';
      normalized.data = { confirmText: raw.confirmText };
      break;
    case 'photo':
      normalized.type = 'photo';
      normalized.data = { hint: raw.hint };
      break;
    default:
      normalized.data = raw;
  }
  return normalized;
}

function renderGeneratedPuzzle(puzzle, role) {
  currentPuzzle = puzzle;
  const taskArea = document.getElementById('taskArea');
  const taskContent = document.getElementById('taskContent');
  taskArea.classList.remove('hidden');
  taskArea.style.animation = 'slideUp 0.4s ease forwards';

  const typeLabels = {
    cipher: { icon: '🔐', label: '暗号破译' },
    sequence: { icon: '📋', label: '真相拼图' },
    riddle: { icon: '🏮', label: '胡同灯谜' },
    spotlight: { icon: '🔦', label: '现场勘察' },
    deduction: { icon: '🧩', label: '推理时刻' },
    quiz: { icon: '🔍', label: '历史之谜' },
    photo: { icon: '📷', label: '实景取证' },
    observe: { icon: '👁', label: '细节发现' }
  };

  const meta = typeLabels[puzzle.type] || { icon: '❓', label: '解谜' };
  document.getElementById('taskIcon').textContent = meta.icon;
  document.getElementById('taskTypeLabel').textContent = meta.label;
  document.getElementById('taskDesc').textContent = puzzle.desc;

  switch (puzzle.type) {
    case 'cipher':
      renderCipherPuzzle(puzzle.data, taskContent);
      break;
    case 'sequence':
      renderSequencePuzzle(puzzle.data, taskContent);
      break;
    case 'riddle':
      renderRiddlePuzzle(puzzle.data, taskContent);
      break;
    case 'spotlight':
      renderSpotlightPuzzle(puzzle.data, taskContent);
      break;
    case 'deduction':
      renderDeductionPuzzle(puzzle.data, taskContent);
      break;
    case 'quiz':
      renderQuizPuzzle(puzzle.data, taskContent);
      break;
    case 'observe':
      renderObservePuzzle(puzzle.data, taskContent);
      break;
    case 'photo':
      renderPhotoPuzzle(puzzle.data, taskContent);
      break;
    default:
      taskContent.innerHTML = `<p class="text-sm text-ink-muted">未知谜题类型: ${puzzle.type}</p>`;
  }
}

// ---- Cipher Puzzle ----
function renderCipherPuzzle(data, container) {
  const table = data.cipher_table || {};
  const entries = Object.entries(table);
  const halfLen = Math.ceil(entries.length / 2);

  let tableHTML = '<div class="cipher-table">';
  entries.forEach(([symbol, value], i) => {
    tableHTML += `
      <div class="cipher-cell">
        <span class="cipher-symbol">${symbol}</span>
        <span class="cipher-arrow">↓</span>
        <span class="cipher-value">${value}</span>
      </div>`;
  });
  tableHTML += '</div>';

  container.innerHTML = `
    <div class="cipher-puzzle">
      <div class="rounded-2xl p-4 mb-4" style="background:linear-gradient(135deg,#2C2820,#3D3128);border:1px solid rgba(255,255,255,0.1);">
        <p class="text-xs font-bold mb-3" style="color:rgba(255,255,255,0.6);">📜 密码对照表</p>
        ${tableHTML}
      </div>
      <div class="rounded-2xl p-4 mb-4" style="background:#F7F5F0;border:2px dashed #D4CFC8;">
        <p class="text-xs font-bold text-ink-muted mb-2">待破译的密文</p>
        <p class="text-2xl font-extrabold text-ink tracking-widest text-center" style="letter-spacing:8px;">${data.cipher_text}</p>
      </div>
      <div class="flex gap-2">
        <input type="text" id="cipherInput" class="input-field flex-1" placeholder="${data.placeholder || '请输入破译结果'}" maxlength="20">
        <button onclick="checkCipher()" class="btn-primary" style="width:auto;padding:14px 24px;">确认</button>
      </div>
    </div>
  `;
}

function checkCipher() {
  const input = document.getElementById('cipherInput');
  const val = input.value.trim();
  if (!val) { showToast('请输入答案', '⚠️'); return; }

  const data = currentPuzzle?.data || {};
  const answer = data.answer || data.correct_answer || data.plaintext || '';
  const isCorrect = val === answer || val.includes(answer) || answer.includes(val);

  handlePuzzleResult(isCorrect);
}

// ---- Sequence Puzzle ----
let sequenceState = { selected: [], shuffled: [] };

function renderSequencePuzzle(data, container) {
  const items = data.items || [];
  const shuffled = items.map((item, i) => ({ text: item, origIdx: i }))
    .sort(() => Math.random() - 0.5);
  sequenceState = { selected: [], shuffled: shuffled };

  container.innerHTML = `
    <div class="sequence-puzzle">
      <p class="text-xs text-ink-muted mb-3">点击卡片，按正确顺序排列：</p>
      <div class="sequence-pool" id="sequencePool">
        ${shuffled.map((item, i) => `
          <div class="seq-card" data-idx="${i}" onclick="selectSeqCard(${i})">
            <span class="seq-num"></span>
            <span class="seq-text">${item.text}</span>
          </div>
        `).join('')}
      </div>
      <div class="sequence-selected" id="sequenceSelected">
        <p class="text-xs text-ink-muted">已选择的顺序：</p>
      </div>
      <div class="flex gap-2 mt-3">
        <button onclick="resetSequence()" class="btn-secondary flex-1">重新排列</button>
        <button onclick="checkSequence()" class="btn-primary flex-1">确认顺序</button>
      </div>
    </div>
  `;
}

function selectSeqCard(idx) {
  if (sequenceState.selected.includes(idx)) return;
  sequenceState.selected.push(idx);

  const card = document.querySelector(`.seq-card[data-idx="${idx}"]`);
  card.classList.add('selected');
  card.querySelector('.seq-num').textContent = sequenceState.selected.length;

  const selArea = document.getElementById('sequenceSelected');
  const tag = document.createElement('span');
  tag.className = 'seq-tag';
  tag.textContent = sequenceState.shuffled[idx].text;
  selArea.appendChild(tag);
}

function resetSequence() {
  sequenceState.selected = [];
  document.querySelectorAll('.seq-card').forEach(c => {
    c.classList.remove('selected');
    c.querySelector('.seq-num').textContent = '';
  });
  const selArea = document.getElementById('sequenceSelected');
  selArea.innerHTML = '<p class="text-xs text-ink-muted">已选择的顺序：</p>';
}

function checkSequence() {
  const data = currentPuzzle?.data || {};
  const items = data.items || [];
  const correctOrder = data.correct_order || data.answer || [];
  if (sequenceState.selected.length !== items.length) {
    showToast('请先选完所有卡片', '⚠️');
    return;
  }

  const selectedOrig = sequenceState.selected.map(i => sequenceState.shuffled[i].origIdx);
  const isCorrect = JSON.stringify(selectedOrig) === JSON.stringify(correctOrder);
  handlePuzzleResult(isCorrect);
}

// ---- Riddle Puzzle ----
function renderRiddlePuzzle(data, container) {
  const options = data.options || [];
  container.innerHTML = `
    <div class="riddle-puzzle">
      <div class="rounded-2xl p-5 mb-4 text-center" style="background:linear-gradient(135deg,#FFF8EC,#FEF3C7);border:2px solid #F59E0B30;">
        <p style="font-size:32px;margin-bottom:12px;">🏮</p>
        <p class="text-base font-bold text-ink leading-relaxed" style="line-height:1.8;">${data.riddle_text}</p>
      </div>
      <div class="space-y-2">
        ${options.map((opt, i) => `
          <button class="option-btn fade-in" style="animation-delay:${i * 0.07}s" onclick="answerRiddle(${i})">${opt}</button>
        `).join('')}
      </div>
    </div>
  `;
}

function answerRiddle(idx) {
  const correctIdx = resolveAnswerIndex(currentPuzzle?.data || {});
  const btns = document.querySelectorAll('.riddle-puzzle .option-btn');
  btns.forEach(b => b.disabled = true);

  if (idx === correctIdx) {
    btns[idx].classList.add('correct');
    handlePuzzleResult(true);
  } else {
    btns[idx].classList.add('wrong');
    handlePuzzleResult(false);
    setTimeout(() => {
      btns.forEach(b => { b.disabled = false; b.classList.remove('wrong'); });
    }, 1800);
  }
}

// ---- Spotlight Puzzle ----
function renderSpotlightPuzzle(data, container) {
  const sceneText = data.scene_text || '';
  // 隐藏关键词，用下划线占位
  const hiddenWord = data.hidden_word || '';
  const displayText = sceneText.replace(hiddenWord, `<span class="spotlight-blank" id="spotBlank">______</span>`);

  container.innerHTML = `
    <div class="spotlight-puzzle">
      <div class="rounded-2xl p-5 mb-4" style="background:linear-gradient(135deg,#1A1612,#2C2820);color:rgba(255,255,255,0.85);line-height:2;">
        <p class="text-xs font-bold mb-3" style="color:#E06C61;">🔦 场景勘察</p>
        <p class="text-sm leading-relaxed" style="font-size:14px;">${displayText}</p>
      </div>
      ${data.hint ? `<div class="rounded-xl p-3 mb-4 text-xs" style="background:#EEF3F6;color:#3D5F6A;">💡 ${data.hint}</div>` : ''}
      <div class="flex gap-2">
        <input type="text" id="spotlightInput" class="input-field flex-1" placeholder="输入你发现的线索词">
        <button onclick="checkSpotlight()" class="btn-primary" style="width:auto;padding:14px 24px;">确认</button>
      </div>
    </div>
  `;
}

function checkSpotlight() {
  const input = document.getElementById('spotlightInput');
  const val = input.value.trim();
  if (!val) { showToast('请输入你发现的线索', '⚠️'); return; }

  const hiddenWord = currentPuzzle?.data?.hidden_word || '';
  const isCorrect = val === hiddenWord || val.includes(hiddenWord) || hiddenWord.includes(val);

  if (isCorrect) {
    const blank = document.getElementById('spotBlank');
    if (blank) {
      blank.textContent = hiddenWord;
      blank.classList.add('found');
    }
  }
  handlePuzzleResult(isCorrect);
}

// ---- Deduction Puzzle ----
function renderDeductionPuzzle(data, container) {
  const clues = data.clues || [];

  container.innerHTML = `
    <div class="deduction-puzzle">
      <div class="space-y-2 mb-4">
        ${clues.map((clue, i) => `
          <div class="deduction-clue fade-in" style="animation-delay:${i * 0.1}s">
            <span class="clue-num">${i + 1}</span>
            <span class="clue-text">${clue}</span>
          </div>
        `).join('')}
      </div>
      <div class="flex gap-2">
        <input type="text" id="deductionInput" class="input-field flex-1" placeholder="根据线索，你的推理结论是？">
        <button onclick="checkDeduction()" class="btn-primary" style="width:auto;padding:14px 24px;">提交推理</button>
      </div>
    </div>
  `;
}

function checkDeduction() {
  const input = document.getElementById('deductionInput');
  const val = input.value.trim();
  if (!val) { showToast('请输入你的推理', '⚠️'); return; }

  const answer = currentPuzzle?.data?.answer || '';
  const keywords = currentPuzzle?.data?.accept_keywords || [];
  const isCorrect = val.includes(answer) || answer.includes(val) ||
    keywords.some(kw => val.includes(kw));

  // 收集线索供后续使用
  state.collectedClues.push(val);

  handlePuzzleResult(isCorrect);
}

// ---- Observe Puzzle ----
function renderObservePuzzle(data, container) {
  const confirmText = data?.confirmText || '我已找到线索 ✓';
  container.innerHTML = `
    <div class="rounded-2xl p-4 text-center" style="background:linear-gradient(135deg,#F7F5F0,#EDE9E0);border:2px dashed #D4CFC8;">
      <p class="text-2xl mb-3">🔍</p>
      <p class="text-xs text-ink-muted mb-4">找到后点击下方按钮</p>
      <button onclick="confirmObserveGenerated()" class="btn-primary">${confirmText}</button>
    </div>
  `;
}

function confirmObserveGenerated() {
  showToast('太棒了！线索已记录 ✅');
  handlePuzzleResult(true);
}

// ---- Photo Puzzle ----
function renderPhotoPuzzle(data, container) {
  const hint = data?.hint || '';
  container.innerHTML = `
    <div class="space-y-3">
      ${hint ? `<div class="rounded-2xl p-3 text-xs leading-relaxed" style="background:#EEF3F6;color:#3D5F6A;">💡 提示：${hint}</div>` : ''}
      <div id="photoPreview" class="rounded-2xl overflow-hidden hidden">
        <div class="w-full h-40 flex items-center justify-center text-4xl" style="background:#F7F5F0;" id="photoImg">📷</div>
      </div>
      <button onclick="triggerPhotoGenerated()" id="photoBtn" class="btn-primary">📷 拍照上传</button>
      <p class="text-center text-xs text-ink-muted" id="photoAttemptHint"></p>
    </div>
  `;
}

function triggerPhotoGenerated() {
  const btn = document.getElementById('photoBtn');
  btn.textContent = 'AI 识别中…';
  btn.disabled = true;
  setTimeout(() => {
    const preview = document.getElementById('photoPreview');
    preview.classList.remove('hidden');
    document.getElementById('photoImg').innerHTML = '<div style="font-size:48px;padding:20px;">🏛</div>';
    document.getElementById('photoAttemptHint').innerHTML = '<span style="color:#8BA082;">识别成功！找得很准确 👍</span>';
    setTimeout(() => { showToast('拍照任务完成！✅'); handlePuzzleResult(true); }, 1200);
  }, 1500);
}

// ---- Quiz Puzzle (generated) ----
function renderQuizPuzzle(data, container) {
  const options = data.options || [];
  container.innerHTML = options.map((opt, i) =>
    `<button class="option-btn mb-2 fade-in" style="animation-delay:${i * 0.07}s" onclick="answerGeneratedQuiz(${i})">${String.fromCharCode(65+i)}. ${opt}</button>`
  ).join('');
}

function resolveAnswerIndex(data) {
  // 兼容各种 API 返回格式
  if (typeof data.answer_index === 'number') return data.answer_index;
  if (typeof data.answer === 'number') return data.answer;
  if (typeof data.answer === 'string') {
    // 可能是 "A" "B" "C" "D" 或数字字符串
    const letter = data.answer.trim().toUpperCase();
    if (['A','B','C','D'].includes(letter)) return letter.charCodeAt(0) - 65;
    const num = parseInt(letter);
    if (!isNaN(num)) return num;
  }
  return 0;
}

function answerGeneratedQuiz(idx) {
  const correctIdx = resolveAnswerIndex(currentPuzzle?.data || {});
  const btns = document.querySelectorAll('#taskContent .option-btn');
  btns.forEach(b => b.disabled = true);

  if (idx === correctIdx) {
    btns[idx].classList.add('correct');
    handlePuzzleResult(true);
  } else {
    btns[idx].classList.add('wrong');
    handlePuzzleResult(false);
    setTimeout(() => {
      btns.forEach(b => { b.disabled = false; b.classList.remove('wrong'); });
    }, 1800);
  }
}

// ---- Common result handler ----
function handlePuzzleResult(isCorrect) {
  if (isCorrect) {
    showGeneratedReaction('right');
    setTimeout(() => advanceNode(), 2500);
  } else {
    showGeneratedReaction('wrong');
  }
}

function showGeneratedReaction(type) {
  const reactionBox = document.getElementById('reactionBox');
  const u = UNIVERSES[state.universe];
  const r = u.roles[state.role];
  if (!r || !currentPuzzle) return;

  const replies = type === 'right' ? currentPuzzle.rightReply : currentPuzzle.wrongReply;
  const text = replies?.[state.role] || replies?.['architect'] || (type === 'right' ? '答对了！继续前进！' : '再想想……');

  document.getElementById('reactionAvatar').textContent = r.emoji;
  document.getElementById('reactionName').textContent = r.subname || r.name;
  document.getElementById('reactionText').textContent = text;
  reactionBox.classList.remove('hidden');
  reactionBox.style.animation = 'slideUp 0.3s ease forwards';
}

function answerQuiz(idx) {
  const node = GAME_NODES[state.currentNode];
  const btns = document.querySelectorAll('#taskContent .option-btn');
  const isCorrect = idx === node.task.answer;
  btns.forEach(b => b.disabled = true);

  if (isCorrect) {
    btns[idx].classList.add('correct');
    showCharacterReaction('right', node);
    setTimeout(() => advanceNode(), 2500);
  } else {
    btns[idx].classList.add('wrong');
    showCharacterReaction('wrong', node);
    setTimeout(() => {
      btns.forEach(b => { b.disabled = false; b.classList.remove('wrong'); });
    }, 1800);
  }
}

function showCharacterReaction(type, node) {
  const reactionBox = document.getElementById('reactionBox');
  const u = UNIVERSES[state.universe];
  const r = u.roles[state.role];
  if (!r) return;

  const replies = type === 'right' ? node.task.rightReply : node.task.wrongReply;
  const text = replies?.[state.role] || replies?.['base'] || replies?.['architect'] || (type === 'right' ? '答对了！继续前进！' : '再想想……');

  document.getElementById('reactionAvatar').textContent = r.emoji;
  document.getElementById('reactionName').textContent = r.subname || r.name;
  document.getElementById('reactionText').textContent = text;
  reactionBox.classList.remove('hidden');
  reactionBox.style.animation = 'slideUp 0.3s ease forwards';
}

function confirmObserve() {
  const node = GAME_NODES[state.currentNode];
  showToast('太棒了！线索已记录 ✅');
  const u = UNIVERSES[state.universe];
  const r = u.roles[state.role];
  if (r) {
    const reactionBox = document.getElementById('reactionBox');
    document.getElementById('reactionAvatar').textContent = r.emoji;
    document.getElementById('reactionName').textContent = r.subname || r.name;
    document.getElementById('reactionText').textContent = '好眼力！不愧是我的学生。继续前进！';
    reactionBox.classList.remove('hidden');
  }
  setTimeout(() => advanceNode(), 2000);
}

function triggerPhoto() {
  state.photoAttempts++;
  const btn = document.getElementById('photoBtn');
  const preview = document.getElementById('photoPreview');
  const imgEl = document.getElementById('photoImg');
  const hint = document.getElementById('photoAttemptHint');

  btn.textContent = 'AI 识别中…';
  btn.disabled = true;

  // Simulate AI validation
  setTimeout(() => {
    preview.classList.remove('hidden');
    imgEl.innerHTML = '<div style="font-size:48px;padding:20px;">🏛</div>';

    if (state.photoAttempts >= 3) {
      // Pity system: auto pass
      const u = UNIVERSES[state.universe];
      const r = u.roles[state.role];
      hint.innerHTML = `<span style="color:#8BA082;">「光线太暗我看不清，你确定找对了就长按通过吧！」— ${r?.subname || '角色'}</span>`;
      btn.textContent = '长按确认通过 ✓';
      btn.disabled = false;
      btn.onmousedown = () => {
        const timer = setTimeout(() => { showToast('已通过！继续前进 ✅'); advanceNode(); }, 1200);
        btn.onmouseup = () => clearTimeout(timer);
      };
    } else if (state.photoAttempts === 1) {
      // First attempt: pass
      hint.innerHTML = `<span style="color:#8BA082;">识别成功！找得很准确 👍</span>`;
      setTimeout(() => { showToast('拍照任务完成！✅'); advanceNode(); }, 1200);
    } else {
      // Second attempt: fail for demo
      hint.innerHTML = `<span style="color:#E06C61;">没找准，再试一次（${state.photoAttempts}/3次）</span>`;
      btn.textContent = '重新拍照';
      btn.disabled = false;
    }
  }, 1800);
}

function advanceNode() {
  if (state.currentNode >= GAME_NODES.length - 1) {
    // All done → ending
    setTimeout(() => showEnding(), 800);
    return;
  }
  // Next node
  const next = state.currentNode + 1;
  state.currentNode = next;
  state.photoAttempts = 0;
  buildMapSpots();

  // Transition animation: fade out panel content
  const panel = document.getElementById('rpgPanel');
  panel.style.opacity = '0';
  panel.style.transform = 'translateY(20px)';
  panel.style.transition = 'all 0.3s';

  setTimeout(() => {
    panel.style.opacity = '1';
    panel.style.transform = 'translateY(0)';
    loadNode(next);
    showToast(`前往：${GAME_NODES[next].title} →`, '📍');
  }, 350);
}

// ====================================================
// Ending
// ====================================================
function showEnding() {
  const u = UNIVERSES[state.universe];
  const r = u.roles[state.role] || Object.values(u.roles)[0];

  document.getElementById('posterRoleEmoji').textContent = r.emoji;
  document.getElementById('posterRoleName').textContent = r.name;
  document.getElementById('achievementTitle').textContent = '🏆 胡同记忆守护者';
  document.getElementById('earnedBadgeName').textContent = '胡同记忆守护者';
  document.getElementById('earnedBadge').querySelector('span').textContent = r.emoji;

  showScreen('s-ending');
  spawnConfetti();
  const badge = document.getElementById('earnedBadge');
  badge.style.animation = 'badgeReveal 0.8s cubic-bezier(0.25,0.8,0.25,1) forwards';
}

function spawnConfetti() {
  const colors = ['#E06C61', '#F59E0B', '#8BA082', '#7A98A5', '#E8E4DE'];
  const area = document.getElementById('confettiArea');
  area.innerHTML = '';
  for (let i = 0; i < 40; i++) {
    const piece = document.createElement('div');
    piece.className = 'confetti-piece';
    piece.style.cssText = `
      left: ${Math.random() * 100}%;
      background: ${colors[Math.floor(Math.random() * colors.length)]};
      width: ${Math.random() * 8 + 6}px;
      height: ${Math.random() * 8 + 6}px;
      border-radius: ${Math.random() > 0.5 ? '50%' : '2px'};
      animation-delay: ${Math.random() * 1.5}s;
      animation-duration: ${2 + Math.random() * 2}s;
    `;
    area.appendChild(piece);
  }
}

function shareAchievement() {
  showToast('成就海报已保存到相册 📸', '✅');
}

function replayWithNewRole() {
  state.scores = {};
  state.role = null;
  showScreen('s-universe');
  showToast('换个角色，再探一次！🔄');
}

// ====================================================
// Profile
// ====================================================
function initProfile() {
  renderBadges();
  renderHistory();
}

function renderBadges() {
  const grid = document.getElementById('badgeGrid');
  if (!grid) return;
  grid.innerHTML = BADGES_DATA.map(b => `
    <div class="text-center cursor-pointer" onclick="showBadgeDetail('${b.id}')">
      <div class="badge-icon mx-auto mb-1 ${b.locked ? 'locked' : ''}" style="background:${b.locked ? '#F3F4F6' : b.color};">
        <span style="font-size:28px;${b.locked ? 'filter:grayscale(1);opacity:0.4;' : ''}">${b.emoji}</span>
        ${!b.locked ? '<div class="badge-shine"></div>' : ''}
      </div>
      <p class="text-xs text-ink-muted truncate" style="max-width:72px;">${b.locked ? '未解锁' : b.name}</p>
    </div>
  `).join('');
}

function showBadgeDetail(id) {
  const badge = BADGES_DATA.find(b => b.id === id);
  if (!badge) return;
  if (badge.locked) {
    showToast('探索更多景区解锁此徽章 🔒', '🔒');
  } else {
    showToast(`${badge.emoji} ${badge.name} · ${badge.venue} · ${badge.date}`, '🏅', 3000);
  }
}

function renderHistory() {
  const list = document.getElementById('historyList');
  if (!list) return;
  list.innerHTML = HISTORY_DATA.map(h => `
    <div class="card-sm p-4">
      <div class="flex items-start gap-3 mb-3">
        <div class="w-12 h-12 rounded-2xl flex items-center justify-center text-2xl flex-shrink-0" style="background:#FCEBE9;">${h.roleEmoji}</div>
        <div class="flex-1">
          <h4 class="font-bold text-ink text-sm">${h.scriptName}</h4>
          <p class="text-xs text-ink-muted">${h.venue} · ${h.role}</p>
          <div class="flex items-center gap-3 mt-1">
            <span class="text-xs text-ink-muted">⏱ ${h.duration}</span>
            <span class="text-xs text-ink-muted">📅 ${h.date}</span>
            <span class="text-xs px-2 py-0.5 rounded-full font-bold" style="background:#EFF9F4;color:#3A7057;">已完成</span>
          </div>
        </div>
      </div>
      <button onclick="replayHistory()" class="w-full text-xs font-bold py-2.5 rounded-pill" style="background:#FCEBE9;color:#E06C61;border:none;cursor:pointer;">🔄 换个角色重玩</button>
    </div>
  `).join('');
}

function replayHistory() {
  state.scores = {};
  state.role = null;
  showToast('即将重新开始，换个角色探索！', '🔄');
  setTimeout(() => showScreen('s-universe'), 1000);
}

// ====================================================
// Settings
// ====================================================
function showSettings() {
  const modal = document.getElementById('settingsModal');
  modal.style.display = 'flex';
}

function hideSettings() {
  document.getElementById('settingsModal').style.display = 'none';
}

function setLang(lang) {
  document.getElementById('langZh').style.background = lang === 'zh' ? '#E06C61' : '#FDFCFA';
  document.getElementById('langZh').style.color = lang === 'zh' ? '#fff' : '#8C857B';
  document.getElementById('langEn').style.background = lang === 'en' ? '#E06C61' : '#FDFCFA';
  document.getElementById('langEn').style.color = lang === 'en' ? '#fff' : '#8C857B';
  showToast(lang === 'zh' ? '已切换为中文' : 'Switched to English', '🌐');
}

function submitFeedback() {
  hideSettings();
  showToast('感谢你的反馈！我们会认真查看的 ❤️', '💌', 3000);
}

// ====================================================
// Utils
// ====================================================
function hexToRgb(hex) {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result ? `${parseInt(result[1], 16)},${parseInt(result[2], 16)},${parseInt(result[3], 16)}` : '61,57,53';
}
