# -*- coding: utf-8 -*-
import json, os

OUT = r"D:/project/default-workspace/data/tier12"

data = {
"quanzhou": [
 {"name":"面线糊","category":"小吃","summary":"以细如发丝的米面线配海鲜、猪杂熬成糊汤，撒胡椒粉与葱花，汤头鲜滑暖胃，是泉州人最日常的早餐。","area":"鲤城区（古城）","source_url":"https://www.quanzhou.gov.cn/zfb/xxgk/zfxxgkzl/qzdt/qzyw/201309/t20130911_141143.htm","source_name":"泉州市人民政府"},
 {"name":"烧肉粽（泉州肉粽）","category":"小吃","summary":"糯米配香菇、板栗、红烧肉等，用箬叶包裹蒸煮，油润咸香、糯而不烂，是泉州端午与日常的招牌小吃。","area":"鲤城区东街","source_url":"https://www.quanzhou.gov.cn/zfb/xxgk/zfxxgkzl/qzdt/qzyw/201309/t20130911_141143.htm","source_name":"泉州市人民政府"},
 {"name":"安海土笋冻","category":"小吃","summary":"以海滩星虫熬煮出胶质凝成冻，配蒜蓉、醋、酱油蘸食，晶莹爽滑、清凉鲜甜，发源于晋江安海。","area":"晋江市安海镇","source_url":"https://www.quanzhou.gov.cn/zfb/xxgk/zfxxgkzl/qzdt/qzyw/201307/t20130708_140876.htm","source_name":"泉州市人民政府"},
 {"name":"蚝仔煎（海蛎煎）","category":"招牌菜","summary":"新鲜海蛎拌地瓜粉浆与蒜苗入锅煎制，再淋蛋液，外酥里嫩、海味十足，是闽南沿海的经典美味。","area":"泉州沿海","source_url":"https://www.quanzhou.gov.cn/zfb/xxgk/zfxxgkzl/qzdt/qzyw/201309/t20130911_141143.htm","source_name":"泉州市人民政府"},
 {"name":"石花膏","category":"小吃","summary":"用石花菜熬煮凝结成膏，刮成细条配糖水与蜂蜜，冰凉清甜、降火解暑，是泉州传统消夏甜品。","area":"鲤城区","source_url":"https://www.quanzhou.gov.cn/zfb/xxgk/zfxxgkzl/qzdt/qzyw/201309/t20130911_141143.htm","source_name":"泉州市人民政府"},
 {"name":"泉州水丸","category":"小吃","summary":"鱼肉或猪肉捶打成茸捏丸，口感弹韧，可煮汤、配面线糊，鲜香爽滑，是泉州人餐桌常见的小吃。","area":"泉州","source_url":"https://www.quanzhou.gov.cn/zfb/xxgk/zfxxgkzl/qzdt/qzyw/201309/t20130911_141143.htm","source_name":"泉州市人民政府"},
 {"name":"姜母鸭","category":"招牌菜","summary":"老姜与麻油煸香后同番鸭慢炖，姜香浓郁、鸭肉酥烂，汤汁醇厚，是闽南冬日滋补的招牌菜。","area":"泉州市区","source_url":"https://www.quanzhou.gov.cn/gastronomy/ch/scdt/sdxw/202605/t20260530_3296044.htm","source_name":"泉州市人民政府"},
 {"name":"润饼菜","category":"小吃","summary":"薄如蝉翼的润饼皮卷胡萝卜丝、豆干、海苔、花生碎等馅料，口感清爽丰富，是闽南节令与家常小吃。","area":"泉州市区","source_url":"https://www.quanzhou.gov.cn/gastronomy/ch/scdt/sdxw/202605/t20260530_3296044.htm","source_name":"泉州市人民政府"},
 {"name":"牛肉羹","category":"招牌菜","summary":"牛肉捶打后裹地瓜粉入滚汤汆熟，肉嫩汤鲜，配咸饭是海丝泉州的经典味觉记忆。","area":"泉州（石狮、官桥等地）","source_url":"https://cbtb.quanzhou.gov.cn/zwgk/zdgk/rddbjy/202411/t20241122_3108685.htm","source_name":"泉州市文化广电和旅游局"},
],
"nanning": [
 {"name":"南宁老友粉","category":"小吃","summary":"以酸笋、豆豉、蒜末、辣椒猛火爆香，加高汤与牛肉末煮成酸辣鲜香的汤粉，是南宁传统小吃的金字招牌。","area":"南宁市区","source_url":"https://wgl.nanning.gov.cn/gzdt/t6503592.html","source_name":"南宁市文化广电和旅游局"},
 {"name":"武鸣柠檬鸭","category":"招牌菜","summary":"土鸭配酸藠头、酸柠檬、酸姜爆炒，酸香开胃、微辣下饭，是南宁武鸣一带的经典名菜。","area":"武鸣区","source_url":"https://wgl.nanning.gov.cn/gzcy/zxtadf/t4850944.html","source_name":"南宁市文化广电和旅游局"},
 {"name":"生榨米粉","category":"小吃","summary":"大米经自然发酵后现榨现煮，粉条爽滑微酸，配碎肉、酸笋、紫苏，是水街世代传承的风味。","area":"西乡塘区水街","source_url":"https://wgl.nanning.gov.cn/gzcy/zxtadf/t299183.html","source_name":"南宁市文化新闻出版广电局"},
 {"name":"横县鱼生","category":"招牌菜","summary":"鲜活鱼切薄如蝉翼，配鱼腥草、柠檬、紫苏等二十余种配料与酱汁拌食，鲜嫩爽口，是横州待客的最高规格。","area":"横州市","source_url":"https://www.nanning.gov.cn/zwgk/fdzdgknr/shgysyjslyxxgk/ggwhty/ggwhtyfw/t5981015.html","source_name":"南宁市文化广电和旅游局"},
 {"name":"壮族五色糯米饭","category":"小吃","summary":"以红蓝草、黄姜等天然植物汁液浸泡糯米蒸成黑红黄白紫五色，清香软糯，寓意五谷丰登。","area":"武鸣区","source_url":"https://www.nanning.gov.cn/zwgk/fdzdgknr/shgysyjslyxxgk/ggwhty/ggwhtyfw/t5981015.html","source_name":"南宁市文化广电和旅游局"},
 {"name":"宾阳酸粉","category":"小吃","summary":"手工蒸粉配炸波肉、烧肠、牛巴与酸黄瓜，浇酸甜卤汁，爽滑开胃，是宾阳的特色小吃。","area":"宾阳县","source_url":"https://wgl.nanning.gov.cn/gzcy/zxtadf/t299183.html","source_name":"南宁市文化新闻出版广电局"},
 {"name":"横县大粽","category":"小吃","summary":"以糯米、绿豆、猪肉为馅，体大丰腴，蒸煮七八小时，味香鲜美，是横州春节必备的节令食品。","area":"横州市","source_url":"https://www.nanning.gov.cn/zwgk/fdzdgknr/shgysyjslyxxgk/ggwhty/ggwhtyfw/t5981015.html","source_name":"南宁市文化广电和旅游局"},
 {"name":"横县茉莉花茶","category":"招牌菜","summary":"以茉莉鲜花与绿茶多次窨制，花香鲜灵、茶味醇爽，是横州“中国茉莉之乡”的代表名产。","area":"横州市","source_url":"https://wgl.nanning.gov.cn/gzcy/zxtadf/t4850944.html","source_name":"南宁市文化广电和旅游局"},
],
"changchun": [
 {"name":"锅包肉","category":"招牌菜","summary":"里脊肉挂糊炸至金黄酥脆，裹上酸甜料汁，外酥里嫩、酸甜可口，是吉菜宴席的王牌名菜。","area":"长春","source_url":"http://wglj.changchun.gov.cn/sy_44789/hyzx/202602/t20260222_3469488.html","source_name":"长春市文化广播电视和旅游局"},
 {"name":"白肉血肠","category":"招牌菜","summary":"五花白肉配新鲜血肠，酸菜汤底同煮，蘸蒜泥韭花，鲜香浓郁，是东北过年的仪式性硬菜。","area":"长春","source_url":"http://wglj.changchun.gov.cn/sy_44789/hyzx/202602/t20260222_3469488.html","source_name":"长春市文化广播电视和旅游局"},
 {"name":"鼎丰真糕点","category":"非遗食品","summary":"百年老字号的传统手工糕点，萨其玛、油茶面、无水蜂蜜蛋糕等酥松绵软，是长春人的老味道。","area":"南关区","source_url":"https://whhlyt.jl.gov.cn/stdt/202507/t20250711_9278390.html","source_name":"吉林省文化和旅游厅"},
 {"name":"酸菜白肉锅","category":"招牌菜","summary":"自家腌酸菜配五花肉、血肠入铜锅同煮，酸香醇厚，配韭菜花腐乳，是东北冬日的暖身锅。","area":"长春","source_url":"http://wglj.changchun.gov.cn/zjwgl_44812/ysczhyc/202611/t20261120_3526489.html","source_name":"长春市文化广播电视和旅游局"},
 {"name":"朝鲜族冷面","category":"小吃","summary":"荞麦面配冰镇酸甜汤、牛肉片、煮蛋与辣白菜，爽滑筋道、清凉解腻，是长春盛夏的消暑风味。","area":"长春","source_url":"http://wglj.changchun.gov.cn/zjwgl_44812/ysczhyc/202611/t20261120_3526489.html","source_name":"长春市文化广播电视和旅游局"},
 {"name":"酱骨头","category":"招牌菜","summary":"猪脊骨、棒骨酱卤至红亮酥烂，肉香浓郁，戴手套啃食配米饭，是东北人的硬菜。","area":"长春","source_url":"http://wglj.changchun.gov.cn/zjwgl_44812/ysczhyc/202611/t20261120_3526489.html","source_name":"长春市文化广播电视和旅游局"},
 {"name":"长春炒粉","category":"小吃","summary":"粗米粉配鸡蛋、肉丝、青菜大火快炒，酱香浓郁，是长春街头巷尾的平价小吃。","area":"长春","source_url":"http://wglj.changchun.gov.cn/zjwgl_44812/ysczhyc/202611/t20261120_3526489.html","source_name":"长春市文化广播电视和旅游局"},
 {"name":"李连贵熏肉大饼","category":"非遗食品","summary":"熏肉肥而不腻、大饼外酥里软，饼夹肉配葱酱，是吉林省国家级非遗代表性小吃。","area":"吉林省（长春市集）","source_url":"https://whhlyt.jl.gov.cn/stdt/202507/t20250711_9278390.html","source_name":"吉林省文化和旅游厅"},
],
"nanchang": [
 {"name":"南昌瓦罐煨汤","category":"非遗食品","summary":"以土瓦罐码入大瓦缸，炭火慢煨数小时，汤清味醇，皮蛋肉饼汤、排骨汤等暖胃鲜香，是南昌的城市名片。","area":"南昌市","source_url":"https://xhq.nc.gov.cn/xhqrmzf/bsxx/202412/93ed21d750014160a692462130ce4083.shtml","source_name":"南昌市西湖区人民政府"},
 {"name":"南昌拌粉","category":"小吃","summary":"米粉烫熟淋辣椒油，拌入萝卜干、花生米、葱花与生抽，爽滑香辣，是南昌人刻在基因里的早餐。","area":"南昌市","source_url":"https://hgt.nc.gov.cn/hgtqrmzf/mtjj/202507/8f10f3dc88c84eedbbb82d16f6e5bb5f.shtml","source_name":"南昌市红谷滩区人民政府"},
 {"name":"白糖糕","category":"小吃","summary":"糯米粉团炸至外酥里糯，裹上白糖霜，软糯带嚼劲，是南昌街头的经典甜品。","area":"南昌市","source_url":"https://hgt.nc.gov.cn/hgtqrmzf/mtjj/202507/8f10f3dc88c84eedbbb82d16f6e5bb5f.shtml","source_name":"南昌市红谷滩区人民政府"},
 {"name":"糊羹","category":"小吃","summary":"木耳、香菇、肉末等勾芡成浓稠羹汤，撒胡椒粉，暖胃鲜香，是南昌的传统市井小吃。","area":"南昌市","source_url":"https://hgt.nc.gov.cn/hgtqrmzf/mtjj/202507/8f10f3dc88c84eedbbb82d16f6e5bb5f.shtml","source_name":"南昌市红谷滩区人民政府"},
 {"name":"蟹脚捞粉","category":"小吃","summary":"蟹脚剁开猛火快炒，蒜香辣椒香入肉，米粉吸足汤汁，辣得过瘾，是南昌蛤蟆街的人气小吃。","area":"南昌市","source_url":"https://hgt.nc.gov.cn/hgtqrmzf/mtjj/202507/8f10f3dc88c84eedbbb82d16f6e5bb5f.shtml","source_name":"南昌市红谷滩区人民政府"},
 {"name":"南昌米粉（制作技艺）","category":"非遗食品","summary":"以本地早米为原料的传统米粉制作技艺，与瓦罐汤、李渡烧酒同列为南昌非遗技艺。","area":"南昌市","source_url":"https://wgxj.nc.gov.cn/wgxlj/rdtabl/202612/e27692a6f0ef47e2acce1762edbee17e.shtml","source_name":"南昌市文化广电旅游局"},
 {"name":"油条包麻糍","category":"小吃","summary":"酥脆油条裹软糯麻糍，撒白糖粉，甜咸交织、外脆里糯，是南昌早市的特色点心。","area":"南昌市","source_url":"https://hgt.nc.gov.cn/hgtqrmzf/mtjj/202507/8f10f3dc88c84eedbbb82d16f6e5bb5f.shtml","source_name":"南昌市红谷滩区人民政府"},
 {"name":"鸡蛋肉饼汤","category":"招牌菜","summary":"土猪肉剁成肉糜配鸡蛋同煨，蛋羹滑嫩裹肉香，汤鲜味醇，是瓦罐汤的经典代表。","area":"南昌市","source_url":"https://hgt.nc.gov.cn/hgtqrmzf/mtjj/202507/8f10f3dc88c84eedbbb82d16f6e5bb5f.shtml","source_name":"南昌市红谷滩区人民政府"},
],
"luoyang": [
 {"name":"洛阳水席（真不同洛阳水席制作技艺）","category":"非遗食品","summary":"以汤羹为主的传统宴席，二十四道菜行云流水轮番上桌，酸辣鲜香俱全，是洛阳饮食的名片。","area":"洛阳市","source_url":"https://www.lylc.gov.cn/2026/12-14/1104913.html","source_name":"洛阳市老城区人民政府"},
 {"name":"牡丹燕菜","category":"招牌菜","summary":"白萝卜切细丝九蒸九晒，配高汤吊成汤羹，形似牡丹、清鲜爽口，是水席的头道大菜。","area":"洛阳市","source_url":"https://wgl.ly.gov.cn/2026/11-25/1100378.html","source_name":"洛阳市文化广电和旅游局"},
 {"name":"洛阳牛肉汤","category":"招牌菜","summary":"牛骨牛肉熬成浓白汤底，配薄嫩牛肉与油旋饼丝，清晨一碗暖胃舒坦，是洛阳人的早餐标配。","area":"洛阳市","source_url":"https://wgl.ly.gov.cn/2026/11-25/1100378.html","source_name":"洛阳市文化广电和旅游局"},
 {"name":"洛阳喝汤习俗","category":"非遗食品","summary":"从牛肉汤、羊肉汤到驴肉汤、豆腐汤，汤馆遍布街巷，清晨喝汤是洛阳千年的市井民俗。","area":"洛阳市","source_url":"https://www.lylc.gov.cn/2026/12-14/1104913.html","source_name":"洛阳市老城区人民政府"},
 {"name":"浆面条","category":"小吃","summary":"以绿豆酸浆煮面条，配黄豆、芹菜，酸香开胃、软糯顺口，是洛阳独有的家常风味。","area":"洛阳市","source_url":"https://www.lylc.gov.cn/2026/12-14/1104913.html","source_name":"洛阳市老城区人民政府"},
 {"name":"西工小街锅贴","category":"小吃","summary":"皮薄馅足、底面金黄酥脆，配香醋辣椒，是洛阳老字号锅贴制作技艺。","area":"西工区","source_url":"https://oss.ly.gov.cn/lyswhgdhlyj/upload/20240909/297ed34a91bc35ac0191d5ef5e760020.pdf","source_name":"洛阳市文化广电和旅游局"},
 {"name":"洛宁蒸肉","category":"小吃","summary":"粉条配少量肉片蒸制，软糯咸香、粉条比肉更入味，是洛宁的传统名吃。","area":"洛宁县","source_url":"https://oss.ly.gov.cn/lyswhgdhlyj/upload/20240909/297ed34a91bc35ac0191d5ef5e760020.pdf","source_name":"洛阳市文化广电和旅游局"},
 {"name":"新安烫面角","category":"小吃","summary":"用烫面做皮、馅鲜汁多，形如角状蒸制，皮薄馅嫩，是新安的名小吃。","area":"新安县","source_url":"https://www.lylc.gov.cn/2026/12-14/1104913.html","source_name":"洛阳市老城区人民政府"},
],
}

for key, items in data.items():
    p = os.path.join(OUT, f"{key}-foods.json")
    with open(p, 'w', encoding='utf-8') as f:
        json.dump(items, f, ensure_ascii=False, indent=2)
    print(key, 'foods=', len(items), '->', p)
