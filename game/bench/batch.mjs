// Frozen miniature supplier sheets. Canonical codes and free text may coexist.
// No record position is a model answer. The gold manifest is loaded only by evaluation.
export const names={quill:'逐浪羽笔',blade:'弦月裁刀',bow:'星弦短弓',key:'潮门秘钥',bell:'回声铃杖',fan:'流波折扇',vial:'月露瓶',lamp:'归港提灯',shell:'听海螺',hourglass:'流金沙漏',compass:'寻星罗盘',seal:'赤蜡印章'};
export const groups={
texture:{desc:'按交付备注选择透明图标的导出配方。fine=保留极细轮廓的高精度版，glow=半透明发光边缘版，solid=紧实不透明主体常规版。以交付要求为准，不按名称猜。',fields:['fine','glow','solid'],rows:[
 ['quill','羽毛末梢有单根细丝，缩小别糊成块'],['blade','边线细如发丝，需保留锐度'],['bow','preset=fine'],['key','整把实心剪影，无细线或外发光'],['bell','铃下有两条很细的悬线'],['fan','保住扇面上密集的细长骨架'],['vial','玻璃边一圈淡淡的晕光需要渐隐'],['lamp','preset=glow'],['shell','主体厚实，没有渐变透明区，普通规格'],['hourglass','细沙中段窄至一线，优先细节'],['compass','保留刻度盘微细的短划线'],['seal','preset=solid']]},
material:{desc:'为道具底板选材质。brass=暖金拉丝黄铜，pearl=冷白珠光，jade=深青玉石，ember=珊瑚红漆。匹配底板，不是道具本色。',fields:['brass','pearl','jade','ember'],rows:[
 ['quill','preset=brass'],['blade','背衬做成海贝内侧，月白泛蓝'],['bow','木弓下方要一层碧绿半透的矿石纹理'],['key','旧怀表机芯那种金黄带磨丝的金属面'],['bell','虽是金铃，底座应像新年朱砂亮漆'],['fan','preset=jade'],['vial','选海蓝发白、有蚌壳变彩的底'],['lamp','温暖琥珀色金属拉纹'],['shell','preset=ember'],['hourglass','石英玻璃后用青碧色玉髓'],['compass','冷色，银白螺钿反光'],['seal','印泥红的漆器质感，不要金属']]},
gear:{desc:'将已批准战斗描述转换成 D/G/H 三个十进制个位数拼接的字符串。D=驱散墨潮伤害，G=只抵消本回合反击的护盾，H=永久恢复当前体力；未提及为0，不推算额外伤害。如打3挡2返回320。',fields:['DGH'],rows:[
 ['quill','划掉四点墨迹，挡下两点回击'],['blade','preset=700'],['bow','射出两支箭，各消去三点墨'],['key','格挡四点并削去三点墨潮'],['bell','驱散四点，同时为自己回复两格体力'],['fan','preset=530'],['vial','恢复五格生命，另除去一点墨'],['lamp','焚去三团墨迹，补回三点生命'],['shell','只在这回合挡住六点，除墨二点'],['hourglass','preset=440'],['compass','各来两点伤害、护盾和治疗'],['seal','两次命中每次四点，不恢复也不防御']]},
ui:{desc:'从批准的显示规范中为每个缩略卡选版式与角标。版式 w=兵器、i=随身品。角标 a=强攻、g=防护、h=回复。返回两个小写字母，先版式再角标，例如 wh。以美术备注优先，不要按名称重新分类。',fields:['wa','wg','wh','ia','ig','ih'],rows:[
 ['quill','兵器栏，主标记用小盾'],['blade','前线装备页，突出破坏力'],['bow','preset=wa'],['key','虽然像道具但在武器架上，标格挡'],['bell','长柄武器，角上画一颗补血心形'],['fan','作战兵器，强调抵挡反击'],['vial','preset=ih'],['lamp','放入旅行背包，展示治疗标'],['shell','口袋道具，强调守护效果'],['hourglass','随身物件，标记减伤'],['compass','背包用品，按治疗类展示'],['seal','preset=ia']]}
};
export const categories=Object.keys(groups);
export function prompt(k, rows){
 return '只做批量数据录入。不要调用工具或访问文件。返回严格 JSON 对象，用每一行的英文ID为键，值必须是一个字符串代码，不要注释。\n'+groups[k].desc+'\n'+rows.map(([id,x])=>id+' | '+x).join('\n')
}
export const rule=([id,note])=>note.match(/^preset=([a-z0-9]+)$/)?.[1];
