/**
 * 领域词表：把「人物画像里的标签」翻译成「问题里可能出现的词」。
 *
 * 推荐引擎只做可解释的关键词命中：有词表就能把「这只股票值不值得买」这种
 * 具体问题落到「投资」领域，再落到带「投资」标签的人物身上。
 * 词表是插件内置的、可预期的；用户也可以在人物画像里改标签。
 *
 * @module dsh-nuwa-personas/lexicon
 */

/** 每个领域的 label 就是人物画像里使用的标签。 */
export const DOMAINS = [
  {
    id: 'investing',
    label: '投资',
    title: '投资与资本配置',
    keywords: [
      '投资', '估值', '股价', '股票', '股票市场', '现金流', '护城河', '资本', '资本配置', '回报', '仓位',
      '风险', '企业价值', '生意', '买入', '卖出', '分红', '复利', '财报', '市场先生', '安全边际',
      '长期持有', 'portfolio', 'valuation', '内在价值', '市盈率', '基金', '债券', '套利',
    ],
  },
  {
    id: 'business',
    label: '商业',
    title: '商业与创业',
    keywords: [
      '创业', '商业', '公司', '市场', '商业模式', '融资', '定价', '竞争', '品牌', '收入', '利润', '增长',
      '规模', '渠道', '获客', '成本结构', '毛利', '商业计划', '生意模式', '买家', '供应链', 'startup',
    ],
  },
  {
    id: 'content',
    label: '内容',
    title: '内容创作与传播',
    keywords: [
      '内容', '视频', '拍摄', '剪辑', '脚本', '选题', '流量', '账号', '粉丝', '播放量', '镜头', '纪录片',
      '自媒体', '爆款', '题材', '创作', '节目', '短视频', '长视频', '封面', '标题党', '投放', '观众',
      '传播', 'up主', 'Vlog',
    ],
  },
  {
    id: 'hardware',
    label: '硬件',
    title: '硬件、机器人与制造',
    keywords: [
      '硬件', '电路', 'PCB', '嵌入式', '单片机', '芯片', '传感器', '机械', '结构', '机器人', '电机', '舵机',
      '焊接', '量产', '供应链', '散热', '电源', '打样', '示波器', '原理图', '固件', '关节', '伺服', '3D打印',
    ],
  },
  {
    id: 'engineering',
    label: '工程',
    title: '工程与系统设计',
    keywords: [
      '工程', '系统', '架构', '模块', '接口', '性能', '可靠性', '调试', '方案', '设计', '测试', '工艺',
      '迭代', '需求', '权衡', '取舍', '约束', '排期', '技术选型', '可维护', '复杂度',
    ],
  },
  {
    id: 'coding',
    label: '编程',
    title: '软件与编程',
    keywords: [
      '代码', '编程', '程序', '函数', '报错', 'bug', '重构', '编译', '算法', '开发', '软件', '数据库',
      '部署', '前端', '后端', '编译器', '类型', '测试用例', '仓库', 'git', 'python', 'javascript', 'typescript',
      '脚本', 'api', '性能优化', '内存', '并发',
    ],
  },
  {
    id: 'comedy',
    label: '喜剧',
    title: '喜剧与表达',
    keywords: [
      '喜剧', '段子', '脱口秀', '笑点', '梗', '包袱', '表演', '舞台', '开场', '节奏', '幽默', '吐槽',
      '自嘲', '观众反应', '文本', '好笑', '现挂', '讲段子',
    ],
  },
  {
    id: 'companion',
    label: '陪伴',
    title: '陪伴与闲聊',
    keywords: [
      '陪伴', '陪我', '聊天', '闲聊', '聊聊', '心情', '情绪', '难过', '安慰', '倾诉', '吐槽', '放松',
      '无聊', '孤独', '焦虑', '压力', '好累', '心累', '疲惫', '晚安', '早安', '不开心', 'emo', '哄我',
      '碎碎念', '摸鱼', '解压',
    ],
  },
  {
    id: 'management',
    label: '管理',
    title: '团队与组织',
    keywords: [
      '管理', '团队', '招聘', '绩效', '沟通', '协作', '决策', '组织', '领导', '同事', '汇报', '会议',
      '裁员', '激励', '人才', '带人', '目标', '复盘', '流程',
    ],
  },
  {
    id: 'product',
    label: '产品',
    title: '产品与体验',
    keywords: [
      '产品', '需求', '体验', '交互', '功能', '原型', '用户研究', 'ab测试', '界面', '用户体验', '版本',
      '留存', '转化', '场景化', '易用',
    ],
  },
  {
    id: 'design',
    label: '视觉',
    title: '视觉与设计',
    keywords: [
      '设计', '配色', '字体', '排版', '视觉', 'logo', '海报', 'ui', '品牌视觉', '美感', '版式', '插画',
      '界面设计', '风格',
    ],
  },
  {
    id: 'learning',
    label: '学习',
    title: '学习与教育',
    keywords: [
      '学习', '教育', '知识', '记忆', '理解', '练习', '读书', '课程', '考试', '笔记', '研究方法', '教学',
      '讲解', '怎么学', '入门', '刻意练习', '知识体系', '高考', '考研', '志愿', '择校', '填报', '专业选择',
      '就业', '选专业', '大学', '学生', '备考', '职业规划', '教育选择', '阶层', '升学', '选科', '志愿填报',
    ],
  },
  {
    id: 'philosophy',
    label: '哲学',
    title: '哲学与心智',
    keywords: [
      '哲学', '人生', '意义', '价值', '幸福', '自由', '选择', '道德', '心理', '认知', '思维方式', '心智',
      '生死', '孤独', '自我', '信念', '原则', '本质',
    ],
  },
  {
    id: 'politics',
    label: '政治',
    title: '政治与权力',
    keywords: [
      '政治', '选举', '总统', '竞选', '选民', '民调', '党派', '关税', '外交', '移民', '国会', '政策博弈',
      '权力', '舆论战', '支持率', '推特治国', '谈判', '辩论', '执政', '当选', '政敌', '白宫', '权力博弈',
    ],
  },
  {
    id: 'marketing',
    label: '营销',
    title: '营销与注意力',
    keywords: [
      '营销', '公关', '注意力经济', '蹭热点', '叙事操控', '个人ip', '炒作', '成功学', '流量变现', '裂变',
      '私域', '种草', '带货', '危机公关', '人设', '造势',
    ],
  },
  {
    id: 'writing',
    label: '写作',
    title: '写作与叙事',
    keywords: [
      '写作', '文章', '文案', '表达', '叙事', '标题', '故事', '演讲', '措辞', '语言', '稿子', '润色',
      '公众号', '结构', '开头', '结尾', '读者',
    ],
  },
  {
    id: 'ai',
    label: 'AI',
    title: 'AI 与智能体',
    keywords: [
      'ai', '模型', '大模型', '提示词', 'prompt', '训练', '推理', '智能体', 'agent', '深度学习', '神经网络',
      '微调', '上下文', 'token', '幻觉', '对齐', 'llm', '多模态',
    ],
  },
  {
    id: 'science',
    label: '科学',
    title: '科学与研究',
    keywords: [
      '科学', '物理', '化学', '实验', '理论', '假设', '证据', '论文', '研究', '数学', '证明', '量子',
      '生物', '统计', '因果', '机制', '第一性原理',
    ],
  },
  {
    id: 'health',
    label: '健康',
    title: '健康与身体',
    keywords: [
      '健康', '睡眠', '运动', '饮食', '身体', '医疗', '医生', '疾病', '康复', '免疫', '营养', '体重',
      '体检', '药物',
    ],
  },
  {
    id: 'law',
    label: '法律',
    title: '法律与合规',
    keywords: [
      '法律', '合同', '合规', '监管', '诉讼', '知识产权', '版权', '隐私', '条款', '侵权', '劳动争议',
      '政策', '法务',
    ],
  },
  {
    id: 'money',
    label: '理财',
    title: '个人财务',
    keywords: [
      '理财', '存款', '消费', '预算', '房贷', '保险', '负债', '记账', '攒钱', '工资', '支出', '家庭财务',
      '提前还贷',
    ],
  },
  {
    id: 'music',
    label: '音乐',
    title: '音乐与声音',
    keywords: ['音乐', '歌曲', '旋律', '编曲', '歌词', '演唱', '乐队', '专辑', '音色', '混音', '作曲', '说唱'],
  },
  {
    id: 'game',
    label: '游戏',
    title: '游戏设计',
    keywords: [
      '游戏', '关卡', '玩家', '玩法', '平衡性', '数值', '引擎', '策划', '体验设计', '付费', '留存率',
      'roguelike', '开放世界',
    ],
  },
]

const BY_LABEL = new Map(DOMAINS.map((domain) => [domain.label, domain]))
const BY_ID = new Map(DOMAINS.map((domain) => [domain.id, domain]))

export function domainByTag(tag) {
  if (typeof tag !== 'string') return undefined
  return BY_LABEL.get(tag.trim()) ?? BY_ID.get(tag.trim().toLowerCase())
}

/** 人物标签 → 领域对象（非领域标签被忽略）。 */
export function domainsOfTags(tags) {
  const out = []
  const seen = new Set()
  for (const tag of Array.isArray(tags) ? tags : []) {
    const domain = domainByTag(tag)
    if (!domain || seen.has(domain.id)) continue
    seen.add(domain.id)
    out.push(domain)
  }
  return out
}

/**
 * 从一段文字里推断领域标签（用于「新人物没有画像时」自动提炼）。
 * 规则：每个领域按关键词出现次数计分，取分数最高的前 N 个（至少 2 分）。
 *
 * @param {string} text frontmatter description + 正文前若干字
 * @param {{ max?: number, threshold?: number }} options
 * @returns {{ tags: string[], scores: Array<{ label: string, score: number }> }}
 */
export function inferTags(text, { max = 3, threshold = 2 } = {}) {
  const haystack = String(text ?? '').toLowerCase()
  const scores = []
  for (const domain of DOMAINS) {
    let score = 0
    for (const keyword of domain.keywords) {
      if (keyword.length < 2) continue
      if (!haystack.includes(keyword.toLowerCase())) continue
      score += 1
    }
    if (score > 0) scores.push({ label: domain.label, score })
  }
  scores.sort((a, b) => b.score - a.score)
  const tags = scores.filter((item) => item.score >= threshold).slice(0, max).map((item) => item.label)
  return { tags, scores }
}

export function allDomainLabels() {
  return DOMAINS.map((domain) => domain.label)
}