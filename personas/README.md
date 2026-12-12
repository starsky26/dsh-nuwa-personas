# 默认人物库

这里是 `dsh-nuwa-personas` 随包发布的**默认人物**。它们和 huashu-nuwa 的 `examples/` 同格式
（`<id>/SKILL.md`），装不装女娲都能用；在浮层里显示为「自带 · 插件默认库」，只读。

| 目录 | 人物 | 什么时候找他 |
| --- | --- | --- |
| `dafeiyu-perspective` | 大肥鱼（DeepSeek 社区吉祥物） | 闲聊、情绪陪伴、把复杂的事讲得轻松一点 |
| `elon-musk-perspective` | 马斯克 | 工程取舍、硬件量产、成本拆解、第一性原理 |
| `steve-jobs-perspective` | 乔布斯 | 产品定义、设计取舍、聚焦、品牌叙事 |
| `charlie-munger-perspective` | 芒格 | 投资判断、生意分析、重大决策、风险排查 |
| `richard-feynman-perspective` | 费曼 | 学习、科学理解、把概念讲清楚 |
| `zhangxuefeng-perspective` | 张雪峰 | 高考志愿、考研择校、专业与职业路径 |
| `naval-perspective` | 纳瓦尔 | 职业选择、个人杠杆、财富与人生取舍 |
| `luo-xiang-perspective` | 罗翔 | 法律常识、伦理困境、公共表达 |

## 这些文件是什么

- **思维模型，不是本人。** 每份 SKILL.md 都是从公开材料里提炼的「怎么想、怎么讲」，不冒充本人发言，
  不编造原话、数据或未公开信息；文末的「来源与边界」写清了这一点。
- **可以改，但改了会被覆盖。** 升级插件会覆盖本目录；要长期定制，请在自己的 `.dsh/skills/`
  里建同 id 的人物，或在面板里给生成人物写画像。
- **画像自动生成。** 面板里的名称/标签/场景/特点/局限，由 `lib/profile.js` 从 frontmatter 与正文
  自动提炼（`tags:` 字段优先）；想调整推荐效果，最直接的办法是改 description 与 `tags:`。

## 授权与致谢

- 结构参考 [huashu-nuwa](https://github.com/alchaincyf/nuwa-skill)（MIT）：人物 Skill 的写法与
  「先在适用场景上触发、再给心智模型与招式」的组织方式。
- 大肥鱼是 DeepSeek 社区对官方鲸鱼形象的二次创作，本文件只取社区里常见的「陪聊 + 打比方 + 不端着」
  的说话方式，不代表 DeepSeek 官方立场。
- 其余人物为公开人物，本目录内容为独立提炼的思维模型，与本人及其机构无关。
- 本目录整体沿用插件仓库的 MIT 许可。