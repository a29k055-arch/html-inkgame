# 墨域 · 新水墨素材包 R1

独立备选素材，不覆盖游戏资源，不改关卡、代码或默认引用。2026-12-07。
- originals/: 原生透明 PNG，3 荷叶、4 荷花、2 鱼、1 龙。花03为无茎俯视，04为斜向短茎。龙及植物不拆分。
- rigs/fish_ink_longtail/、rigs/fish_ink_river/：每鱼8层（头、身体前后段、尾、左右胸鳍、左右腹鳍），完整原坐标 PNG、裁边 textures、rig.json、source、静态合成图。
- rig 坐标 x 向右、y 向下，头→尾中心线；鳍根采用原画纹理局部重叠补图，主体下覆盖接缝；不声称已完整重画原来不可见的解剖结构，须仍随头部网格。
- 使用现有 previews/creature-rig/runtime/ink-creature.mjs，鱼头/身/尾导入后连续网格变形，不要逐段刚性旋转。鳍以独立 pivot、phase 和 rootRepair 接到脊线。demo.html 仅独立演示，不对原游戏产生影响。
- 本包是动画准备版，极端转角与实际游戏画面仍需验证。原始 PNG 未改变。
- build-rigs.cjs 可重建各层，需要 Node 和 sharp（可指定 SHARP_PATH）。
