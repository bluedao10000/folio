import Foundation

/// Declarative per-character theme registry for Folio's in-page acrobatic chat stage.
/// Adding future characters only requires registering a new theme entry + prop atlas without changing engine physics.
struct CompanionAcrobatTheme: Sendable {
  let id: String
  let assetKey: String
  let displayName: String
  let propAtlasBaseName: String
  let bundledCharacterAtlasName: String?
  let toysLabel: String
  let productionReady: Bool
  let debutLine: String
  let tossSeedLine: String
  let tossAgainLine: String
  let calledLine: String
  let caughtLine: String
  let teaseLine: String
  let teaseBusyLine: String
  let rollLine: String
  let foundHidingLine: String
  let chatSentLine: String
  let lampOnLine: String
  let lampOffLine: String
  let windmillLine: String
  let dollLine: String
  let bloomLine: String

  static let maomao = CompanionAcrobatTheme(
    id: "apothecary-maomao",
    assetKey: "apothecary-diaries-s3-2026/maomao",
    displayName: "猫猫",
    propAtlasBaseName: "acrobat-props",
    bundledCharacterAtlasName: nil,
    toysLabel: "药房小物",
    productionReady: true,
    debutLine: "嘘…别跑，让我抓这颗种子！",
    tossSeedLine: "飞起来啦！",
    tossAgainLine: "再来一颗！",
    calledLine: "来啦！",
    caughtLine: "抓到你啦！",
    teaseLine: "在研究药草呢。",
    teaseBusyLine: "等我一下！",
    rollLine: "就这一次哦！",
    foundHidingLine: "被你发现了！",
    chatSentLine: "让我听听看！",
    lampOnLine: "灯亮了，影子回来了。",
    lampOffLine: "灯灭了，影子藏起来咯。",
    windmillLine: "借点风来！",
    dollLine: "影子在点头！",
    bloomLine: "真的开花了！"
  )

  static let jinshi = CompanionAcrobatTheme(
    id: "imperial-jinshi",
    assetKey: "apothecary-diaries-s3-2026/jinshi",
    displayName: "壬氏",
    propAtlasBaseName: "jinshi-props",
    bundledCharacterAtlasName: "jinshi-atlas",
    toysLabel: "宫廷雅物",
    productionReady: true,
    debutLine: "失礼了…这枚月华珠倒是颇有趣味。",
    tossSeedLine: "接稳了。",
    tossAgainLine: "再来一次也无妨。",
    calledLine: "这就过去。",
    caughtLine: "抓到你了。",
    teaseLine: "别乱动本官的衣袖。",
    teaseBusyLine: "且慢，先让我落脚！",
    rollLine: "仅此一次，不可外传！",
    foundHidingLine: "咳…你何时看穿的？",
    chatSentLine: "且听你细说。",
    lampOnLine: "宫灯一亮，玉佩的影子也清晰了。",
    lampOffLine: "灯影暗下，倒添几分静谧。",
    windmillLine: "清风徐来，扇影正好。",
    dollLine: "玉佩晃得可真欢。",
    bloomLine: "紫牡丹开了，倒配此景。"
  )

  static let registry: [String: CompanionAcrobatTheme] = [
    maomao.assetKey: maomao,
    jinshi.assetKey: jinshi,
  ]

  static func theme(for assetKey: String?) -> CompanionAcrobatTheme? {
    guard let assetKey, !assetKey.isEmpty else { return nil }
    return registry[assetKey]
  }

  static func isSupported(_ assetKey: String?) -> Bool {
    theme(for: assetKey)?.productionReady == true
  }
}
