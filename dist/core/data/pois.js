// POI 库（离线）：8 座城市 + 通用模板，驱动行程生成
// 北京 337 处来自 Gitee「machine_learning」；厦门/济南/贵阳/太原 183 处来自官方文旅公开数据。
// 统一转换为 offline-poi.js 后，由本文件映射到行程内部点位结构。
import { OFFLINE_POI } from './offline-poi.js';

function shortPoiDesc(p) {
  var s = String(p.summary || '').replace(/\s+/g, ' ').trim();
  var m = /^(.{10,74}?[。！？])/.exec(s);
  if (m) return m[1];
  return s.length > 68 ? s.slice(0, 67) + '…' : s;
}

// 将离线知识记录映射为行程内部点位：保留主题/官方标签，并补上偏好体系可识别的标签。
function buildCitySpots(city) {
  return OFFLINE_POI.filter(function (p) { return p.city === city; }).map(function (p) {
    var tags = (p.tags || []).slice();
    var themeTags = p.theme === '博物展馆' ? ['博物馆', '人文']
      : p.theme === '历史古迹' ? ['人文', '历史']
      : p.theme === '自然山水' ? ['自然']
      : ['休闲娱乐'];
    for (var i = 0; i < themeTags.length; i++) {
      if (tags.indexOf(themeTags[i]) < 0) tags.push(themeTags[i]);
    }
    var best = (p.theme === '自然山水' || p.theme === '历史古迹') ? 'morning' : 'afternoon';
    return {
      name: p.canonical_name,
      area: p.district || (p.city + '市'),
      cost: 0,
      costKnown: false,
      duration: p.theme === '自然山水' ? 150 : 120,
      tags: tags,
      best: best,
      desc: shortPoiDesc(p),
      poiId: p.entity_id,
      theme: p.theme,
      level: p.level || '',
      lat: p.lat,
      lng: p.lng,
      sourceUrl: p.source_url || ''
    };
  });
}

var BEIJING_SPOTS = buildCitySpots('北京');
var XIAMEN_SPOTS = buildCitySpots('厦门');
var JINAN_SPOTS = buildCitySpots('济南');
var GUIYANG_SPOTS = buildCitySpots('贵阳');
var TAIYUAN_SPOTS = buildCitySpots('太原');

export const CITIES_POI = {
  hangzhou: {
    key: 'hangzhou',
    name: '杭州',
    aliases: ['杭州', '西湖', '临安'],
    hotelArea: '西湖/凤起路地铁站附近',
    spots: [
      { name: '断桥残雪', area: '西湖', cost: 0, duration: 90, tags: ['自然', '拍照'], best: 'morning', desc: '清晨人少，白堤一侧光线最好' },
      { name: '灵隐寺', area: '西湖西侧', cost: 75, duration: 150, tags: ['人文', '寺庙'], best: 'morning', desc: '飞来峰造像值得慢慢看，殿内勿拍照' },
      { name: '河坊街', area: '吴山广场', cost: 0, duration: 90, tags: ['美食', '购物'], best: 'evening', desc: '小吃集中，傍晚灯笼亮起更好看' },
      { name: '西溪湿地', area: '城西', cost: 80, duration: 180, tags: ['自然', '慢节奏'], best: 'morning', desc: '坐摇橹船比步行省力' },
      { name: '龙井村', area: '西湖西南', cost: 0, duration: 120, tags: ['茶', '自然'], best: 'afternoon', desc: '茶农家里喝茶先问价' },
      { name: '中国丝绸博物馆', area: '玉皇山', cost: 0, duration: 120, tags: ['博物馆', '下雨备选'], best: 'afternoon', desc: '免费，周一闭馆' }
    ],
    foods: [
      { name: '片儿川', area: '奎元馆', cost: 28, desc: '杭州人的早餐面' },
      { name: '葱包桧', area: '河坊街', cost: 12, desc: '现压现吃' },
      { name: '龙井虾仁', area: '楼外楼', cost: 168, desc: '杭帮菜代表，两人份' },
      { name: '定胜糕', area: '河坊街', cost: 8, desc: '甜口小点心' },
      { name: '杭帮家常菜', area: '外婆家', cost: 75, desc: '人均，排队久可先取号' }
    ]
  },
  chengdu: {
    key: 'chengdu',
    name: '成都',
    aliases: ['成都', '蓉城', '春熙路'],
    hotelArea: '春熙路/天府广场地铁站附近',
    spots: [
      { name: '宽窄巷子', area: '青羊区', cost: 0, duration: 120, tags: ['人文', '拍照'], best: 'evening', desc: '傍晚人少一点，巷子里有掏耳朵' },
      { name: '人民公园', area: '青羊区', cost: 0, duration: 90, tags: ['慢节奏', '茶'], best: 'morning', desc: '鹤鸣茶社点一杯盖碗茶坐一上午' },
      { name: '武侯祠', area: '武侯区', cost: 50, duration: 120, tags: ['人文', '历史'], best: 'morning', desc: '红墙竹影是经典机位' },
      { name: '杜甫草堂', area: '青羊区', cost: 50, duration: 120, tags: ['人文'], best: 'afternoon', desc: '雨天更有意境' },
      { name: '东郊记忆', area: '成华区', cost: 0, duration: 120, tags: ['拍照', '夜生活'], best: 'evening', desc: '老厂房改造，晚上有演出' },
      { name: '锦里', area: '武侯区', cost: 0, duration: 90, tags: ['美食', '购物'], best: 'evening', desc: '小吃偏贵，看灯可以' }
    ],
    foods: [
      { name: '钟水饺', area: '总府路', cost: 22, desc: '红油微甜' },
      { name: '担担面', area: '老字号面馆', cost: 16, desc: '干拌更香' },
      { name: '冷锅串串', area: '玉林', cost: 60, desc: '人均，选微辣先试' },
      { name: '冰粉', area: '街边', cost: 10, desc: '解辣必备' },
      { name: '川菜家常馆', area: '玉林/建设路', cost: 70, desc: '人均，微辣提前说' }
    ]
  },
  xian: {
    key: 'xian',
    name: '西安',
    aliases: ['西安', '长安', '兵马俑'],
    hotelArea: '钟楼/永宁门地铁站附近',
    spots: [
      { name: '西安城墙', area: '永宁门', cost: 54, duration: 150, tags: ['人文', '拍照'], best: 'afternoon', desc: '租自行车环城约 100 分钟' },
      { name: '陕西历史博物馆', area: '小寨', cost: 0, duration: 180, tags: ['博物馆', '下雨备选'], best: 'morning', desc: '需提前实名预约，周一闭馆' },
      { name: '大雁塔', area: '雁塔区', cost: 40, duration: 90, tags: ['人文'], best: 'afternoon', desc: '北广场音乐喷泉晚 8 点' },
      { name: '回民街', area: '莲湖区', cost: 0, duration: 90, tags: ['美食'], best: 'evening', desc: '往里走比街口实惠' },
      { name: '兵马俑', area: '临潼', cost: 120, duration: 240, tags: ['人文', '必去'], best: 'morning', desc: '建议请官方讲解，避开野导' },
      { name: '大唐不夜城', area: '雁塔区', cost: 0, duration: 120, tags: ['夜生活', '拍照'], best: 'evening', desc: '晚上 7 点后灯亮' }
    ],
    foods: [
      { name: '肉夹馍', area: '子午路张记', cost: 15, desc: '腊汁肉夹馍' },
      { name: 'biangbiang 面', area: '南门附近', cost: 25, desc: '宽面配油泼辣子' },
      { name: '羊肉泡馍', area: '老孙家', cost: 45, desc: '自己掰馍更有仪式感' },
      { name: '甑糕', area: '回民街', cost: 10, desc: '糯米红枣，趁热吃' },
      { name: '胡辣汤', area: '早餐铺', cost: 12, desc: '配油条' }
    ]
  },
  beijing: {
    key: 'beijing',
    name: '北京',
    aliases: ['北京', '北京市', '首都', '京城', '紫禁城'],
    hotelArea: '东城/西城地铁站附近',
    spots: BEIJING_SPOTS,
    foods: [
      { name: '北京烤鸭', area: '前门/大栅栏', cost: 128, desc: '两人点半只更合适，现片现吃' },
      { name: '老北京炸酱面', area: '胡同面馆', cost: 28, desc: '面码齐全，拌开再吃' },
      { name: '铜锅涮肉', area: '牛街/前门', cost: 95, desc: '人均，清汤铜锅配麻酱' },
      { name: '豆汁焦圈', area: '老北京早点铺', cost: 15, desc: '口味很挑人，先小口试' },
      { name: '驴打滚', area: '护国寺小吃', cost: 18, desc: '黄豆面糯米卷，甜口点心' }
    ]
  },
  xiamen: {
    key: 'xiamen',
    name: '厦门',
    aliases: ['厦门', '厦门市', '鹭岛'],
    hotelArea: '中山路/思明南路附近',
    spots: XIAMEN_SPOTS,
    foods: [
      { name: '沙茶面', area: '中山路/八市', cost: 25, desc: '花生沙茶汤底，先选配料再下单' },
      { name: '海蛎煎', area: '中山路小吃摊', cost: 25, desc: '现煎海蛎配甜辣酱' },
      { name: '姜母鸭', area: '老城区餐馆', cost: 45, desc: '姜香浓，适合两人分食' },
      { name: '土笋冻', area: '八市', cost: 20, desc: '口感特别，蘸酱醋蒜吃' },
      { name: '花生汤', area: '早餐铺', cost: 12, desc: '甜口，配油条更常见' }
    ]
  },
  jinan: {
    key: 'jinan',
    name: '济南',
    aliases: ['济南', '济南市', '泉城'],
    hotelArea: '泉城广场/芙蓉街附近',
    spots: JINAN_SPOTS,
    foods: [
      { name: '把子肉', area: '老城区快餐店', cost: 20, desc: '米饭浇卤汁，配豆腐海带' },
      { name: '甜沫', area: '早餐铺', cost: 8, desc: '咸口小米粥，济南人的早点' },
      { name: '油旋', area: '芙蓉街', cost: 5, desc: '葱香酥脆，趁热吃' },
      { name: '草包包子', area: '老字号门店', cost: 25, desc: '皮薄多汁，先点一笼尝鲜' },
      { name: '甏肉干饭', area: '老街小馆', cost: 22, desc: '卤肉配米饭和卤菜' }
    ]
  },
  guiyang: {
    key: 'guiyang',
    name: '贵阳',
    aliases: ['贵阳', '贵阳市', '筑城', '林城'],
    hotelArea: '喷水池/大十字地铁站附近',
    spots: GUIYANG_SPOTS,
    foods: [
      { name: '肠旺面', area: '早餐铺', cost: 18, desc: '红油脆哨，口味偏辣' },
      { name: '丝娃娃', area: '老城区小吃店', cost: 25, desc: '薄饼卷素菜，酸汤蘸水是灵魂' },
      { name: '酸汤鱼', area: '黔菜馆', cost: 68, desc: '酸辣红汤，人均价格先确认' },
      { name: '花溪牛肉粉', area: '花溪/市区粉店', cost: 18, desc: '清汤或红汤，先点小碗' },
      { name: '恋爱豆腐果', area: '夜市/小吃摊', cost: 10, desc: '折耳根蘸水可选少放' }
    ]
  },
  taiyuan: {
    key: 'taiyuan',
    name: '太原',
    aliases: ['太原', '太原市', '并州', '晋阳'],
    hotelArea: '柳巷/钟楼街附近',
    spots: TAIYUAN_SPOTS,
    foods: [
      { name: '刀削面', area: '老面馆', cost: 22, desc: '番茄鸡蛋或肉臊浇头' },
      { name: '过油肉', area: '晋菜馆', cost: 48, desc: '外软里嫩的经典晋菜' },
      { name: '莜面栲栳栳', area: '粗粮馆', cost: 28, desc: '配蘸料吃，口感筋道' },
      { name: '太原头脑', area: '老字号早点铺', cost: 25, desc: '滋补药膳味，冬季常见' },
      { name: '碗托', area: '街头小吃', cost: 10, desc: '荞面制成，蒜醋辣油调味' }
    ]
  }
};

export const GENERIC_POI = {
  key: 'generic',
  name: '目的地',
  aliases: [],
  hotelArea: '市中心地铁站附近',
  spots: [
    { name: '老城步行街', area: '老城区', cost: 0, duration: 90, tags: ['人文', '拍照'], best: 'evening', desc: '先熟悉城市肌理' },
    { name: '市博物馆', area: '文化区', cost: 0, duration: 150, tags: ['博物馆', '下雨备选'], best: 'morning', desc: '多数免费，周一闭馆' },
    { name: '城市公园', area: '中心区', cost: 0, duration: 90, tags: ['自然', '慢节奏'], best: 'morning', desc: '看本地人晨练' },
    { name: '在地菜市场', area: '老城区', cost: 0, duration: 60, tags: ['美食', '烟火气'], best: 'morning', desc: '上午 9 点前最新鲜' },
    { name: '滨水步道', area: '滨江区', cost: 0, duration: 90, tags: ['自然', '拍照'], best: 'afternoon', desc: '日落前一小时光线好' },
    { name: '文创园', area: '新城区', cost: 30, duration: 120, tags: ['拍照', '购物'], best: 'afternoon', desc: '咖啡店与展览集中' }
  ],
  foods: [
    { name: '本地早餐', area: '街边', cost: 15, desc: '跟着排队的人买' },
    { name: '老字号面馆', area: '老城区', cost: 30, desc: '中午 12 点前到' },
    { name: '夜市小吃', area: '夜市街', cost: 45, desc: '人均，注意卫生' },
    { name: '家常菜馆', area: '居民区', cost: 60, desc: '人均，避开景区门口' },
    { name: '本地甜品', area: '老城区', cost: 12, desc: '饭后一份' }
  ]
};

export function matchCity(destination) {
  var d = String(destination || '');
  if (!d) return null;
  var keys = Object.keys(CITIES_POI);
  for (var i = 0; i < keys.length; i++) {
    var c = CITIES_POI[keys[i]];
    for (var j = 0; j < c.aliases.length; j++) {
      if (d.indexOf(c.aliases[j]) >= 0) return c;
    }
  }
  return null;
}
