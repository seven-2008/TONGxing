/**
 * 目的地真实场所库（景点 + 美食门店 / 美食街区）
 * ============================================================
 * 用途：让「偏好」落到目的地可去的真实景点与餐饮门店，给出名称、地址、
 *       类别、参考坐标、人均/门票参考与招牌/亮点，并用于方案页地图标记、
 *       按天时间轴与「地图查看」（wx.openLocation）。
 *
 * 覆盖范围：45 个城市（4 个直辖市 + 27 个省会/自治区首府 + 港澳台 6 城 + 8 个热门旅游城市），
 *           共 232 个景点、188 个美食门店/街区。
 *
 * 数据边界（界面已逐项标注，必须如实告知用户）：
 *   - 名称、地址为公开的真实景点 / 餐饮门店 / 美食街区；
 *   - 坐标为公开地图参考坐标（已转 gcj02 近似值，港澳台按原坐标），仅作位置示意，不作导航；
 *   - 人均、门票为参考值，营业状态、票价与菜单以现场为准；
 *   - 未收录城市不编造数据，返回空并提示使用「地图选点」或配置实时 POI Key。
 *
 * 依赖：无（纯数据）。调用方：utils/poi-db.js、utils/poi-api.js。
 */

/** 景点类型（与偏好面板选项一致） */
var SPOT_TYPES = ['历史类', '人文类', '自然景观', '其他'];

/** 全部内置城市 */
var PLACES = {
    '北京': {
        spots: [
            { name: '故宫博物院', type: '历史类', address: '北京市东城区景山前街4号', highlight: '明清皇宫建筑群，中轴线核心，珍宝馆与钟表馆', ticket: '门票参考 ¥60（需预约）', lat: 39.9188, lon: 116.3970 },
            { name: '天坛公园', type: '历史类', address: '北京市东城区天坛东里甲1号', highlight: '明清祭天建筑群，祈年殿与回音壁', ticket: '联票参考 ¥34', lat: 39.8813, lon: 116.4104 },
            { name: '中国国家博物馆', type: '人文类', address: '北京市东城区东长安街16号', highlight: '中华文明通史陈列，古代中国展厅', ticket: '免费预约', lat: 39.9051, lon: 116.4017 },
            { name: '颐和园', type: '自然景观', address: '北京市海淀区新建宫门路19号', highlight: '皇家园林，昆明湖与万寿山', ticket: '门票参考 ¥30', lat: 39.9980, lon: 116.2818 },
            { name: '北京环球度假区', type: '其他', address: '北京市通州区环球大道1号', highlight: '主题乐园，哈利·波特、变形金刚等七大景区', ticket: '门票参考 ¥418 起', lat: 39.8560, lon: 116.6834 },
        ],
        foods: [
            { name: '四季民福烤鸭店（故宫店）', category: '京菜·烤鸭', address: '北京市东城区南池子大街11号', avgPrice: 160, signature: '北京烤鸭、贝勒烤肉、宫廷小吃', lat: 39.9196, lon: 116.3535 },
            { name: '便宜坊烤鸭（鲜鱼口店）', category: '京菜·烤鸭', address: '北京市东城区前门鲜鱼口街', avgPrice: 130, signature: '焖炉烤鸭、蔬香酥皮鸭', lat: null, lon: null },
            { name: '姚记炒肝（鼓楼店）', category: '北京小吃', address: '北京市东城区鼓楼东大街311号', avgPrice: 40, signature: '炒肝、猪肉大葱包子、卤煮', lat: 39.9409, lon: 116.3968 },
            { name: '牛街清真小吃街', category: '小吃街', address: '北京市西城区牛街', avgPrice: 40, signature: '白记年糕、聚宝源涮肉、豆汁、驴打滚', lat: 39.8870, lon: 116.3633 },
        ],
    },
    '上海': {
        spots: [
            { name: '外滩', type: '人文类', address: '上海市黄浦区中山东一路', highlight: '万国建筑博览群，黄浦江夜景', ticket: '免费', lat: 31.2374, lon: 121.4900 },
            { name: '豫园', type: '历史类', address: '上海市黄浦区福佑路168号', highlight: '明代江南园林，城隍庙老城厢', ticket: '门票参考 ¥40', lat: 31.2269, lon: 121.4922 },
            { name: '上海博物馆（人民广场馆）', type: '人文类', address: '上海市黄浦区人民大道201号', highlight: '青铜器、书画与陶瓷馆藏', ticket: '免费预约', lat: 31.2283, lon: 121.4756 },
            { name: '上海植物园', type: '自然景观', address: '上海市徐汇区龙吴路1111号', highlight: '城市植物园，四季花展', ticket: '免费', lat: 31.1479, lon: 121.4443 },
            { name: '上海迪士尼度假区', type: '其他', address: '上海市浦东新区川沙新镇黄赵路310号', highlight: '主题乐园，奇幻童话城堡与花车巡游', ticket: '门票参考 ¥475 起', lat: 31.1412, lon: 121.6664 },
        ],
        foods: [
            { name: '老吉士酒家（天平路店）', category: '本帮菜', address: '上海市徐汇区天平路41号', avgPrice: 180, signature: '红烧肉、葱烤鲫鱼、蟹粉豆腐', lat: null, lon: null },
            { name: '绿波廊（豫园店）', category: '本帮菜·点心', address: '上海市黄浦区豫园路115号', avgPrice: 150, signature: '蟹粉小笼、眉毛酥、松鼠鳜鱼', lat: null, lon: null },
            { name: '大壶春（四川中路店）', category: '上海小吃', address: '上海市黄浦区四川中路136号', avgPrice: 30, signature: '全发面生煎、牛肉粉丝汤', lat: 31.2347, lon: 121.4893 },
            { name: '黄河路美食街', category: '小吃街', address: '上海市黄浦区黄河路', avgPrice: 60, signature: '国际饭店蝴蝶酥、佳家汤包、排骨年糕', lat: 31.2332, lon: 121.4718 },
        ],
    },
    '天津': {
        spots: [
            { name: '天津之眼摩天轮', type: '其他', address: '天津市红桥区永乐桥', highlight: '海河上的地标摩天轮，夜景视野', ticket: '门票参考 ¥70', lat: null, lon: null },
            { name: '五大道文化旅游区', type: '历史类', address: '天津市和平区重庆道', highlight: '近代洋楼建筑群，马车游览', ticket: '免费', lat: 39.1097, lon: 117.2038 },
            { name: '古文化街', type: '人文类', address: '天津市南开区通北路', highlight: '津门故里，天后宫与老字号', ticket: '免费', lat: 39.1440, lon: 117.1926 },
            { name: '天津博物馆', type: '人文类', address: '天津市河西区平江道62号', highlight: '天津历史与书画馆藏', ticket: '免费预约', lat: 39.0851, lon: 117.2118 },
            { name: '盘山风景名胜区', type: '自然景观', address: '天津市蓟州区官庄镇', highlight: '京东第一名山，摩崖石刻', ticket: '门票参考 ¥78', lat: 40.1021, lon: 117.2859 },
        ],
        foods: [
            { name: '狗不理（山东路总店）', category: '津菜·包子', address: '天津市和平区山东路77号', avgPrice: 80, signature: '猪肉包、津味小吃', lat: 39.1250, lon: 117.1989 },
            { name: '耳朵眼炸糕（北门外店）', category: '天津小吃', address: '天津市红桥区北门外大街', avgPrice: 20, signature: '豆沙炸糕、麻团', lat: 39.1333, lon: 117.1846 },
            { name: '桂园餐厅', category: '津菜', address: '天津市南开区水上公园北路', avgPrice: 90, signature: '八珍豆腐、黑蒜子牛肉粒', lat: null, lon: null },
            { name: '南市食品街', category: '小吃街', address: '天津市和平区南市食品街', avgPrice: 40, signature: '煎饼馃子、麻花、锅巴菜、耳朵眼炸糕', lat: 39.1329, lon: 117.1839 },
        ],
    },
    '重庆': {
        spots: [
            { name: '洪崖洞民俗风貌区', type: '人文类', address: '重庆市渝中区嘉陵江滨江路88号', highlight: '吊脚楼建筑群，山城夜景', ticket: '免费', lat: null, lon: null },
            { name: '磁器口古镇', type: '历史类', address: '重庆市沙坪坝区磁南街', highlight: '千年古镇，嘉陵江畔老街', ticket: '免费', lat: 29.5809, lon: 106.4502 },
            { name: '重庆中国三峡博物馆', type: '人文类', address: '重庆市渝中区人民路236号', highlight: '三峡文物与巴渝文化', ticket: '免费', lat: null, lon: null },
            { name: '武隆天生三桥', type: '自然景观', address: '重庆市武隆区仙女山镇', highlight: '喀斯特天生桥群与天坑', ticket: '门票参考 ¥125', lat: null, lon: null },
            { name: '解放碑步行街', type: '人文类', address: '重庆市渝中区民族路', highlight: '重庆城市地标与商圈', ticket: '免费', lat: 29.5545, lon: 106.5795 },
        ],
        foods: [
            { name: '珮姐老火锅（较场口店）', category: '火锅', address: '重庆市渝中区民生路', avgPrice: 110, signature: '九宫格牛油火锅、毛肚、鸭肠', lat: 29.5623, lon: 106.5808 },
            { name: '小天鹅火锅（洪崖洞店）', category: '火锅', address: '重庆市渝中区嘉陵江滨江路', avgPrice: 100, signature: '毛肚、鸭肠、黄喉', lat: null, lon: null },
            { name: '花市豌杂面', category: '重庆小面', address: '重庆市渝中区民生路', avgPrice: 20, signature: '豌杂面、牛肉面', lat: null, lon: null },
            { name: '八一好吃街', category: '小吃街', address: '重庆市渝中区八一路', avgPrice: 40, signature: '酸辣粉、山城小汤圆、烤脑花', lat: null, lon: null },
        ],
    },
    '石家庄': {
        spots: [
            { name: '正定古城', type: '历史类', address: '石家庄市正定县正定镇', highlight: '古城墙、隆兴寺与荣国府', ticket: '免费（隆兴寺参考 ¥50）', lat: null, lon: null },
            { name: '河北博物院', type: '人文类', address: '石家庄市长安区东大街4号', highlight: '满城汉墓金缕玉衣、长信宫灯', ticket: '免费预约', lat: 38.0408, lon: 114.5227 },
            { name: '西柏坡纪念馆', type: '历史类', address: '石家庄市平山县西柏坡镇', highlight: '革命圣地，中共中央旧址', ticket: '免费预约', lat: 38.3400, lon: 113.9448 },
            { name: '抱犊寨', type: '自然景观', address: '石家庄市鹿泉区抱犊寨', highlight: '山顶石寨，俯瞰平原', ticket: '门票参考 ¥65', lat: 38.0931, lon: 114.2670 },
            { name: '嶂石岩', type: '自然景观', address: '石家庄市赞皇县嶂石岩镇', highlight: '丹霞地貌与回音壁', ticket: '门票参考 ¥50', lat: 37.5988, lon: 114.2133 },
        ],
        foods: [
            { name: '中和轩饭庄', category: '清真菜', address: '石家庄市长安区中山东路', avgPrice: 70, signature: '羊肉蒸饺、扒羊肉', lat: null, lon: null },
            { name: '勒泰庄里街', category: '小吃街', address: '石家庄市长安区中山东路勒泰中心', avgPrice: 50, signature: '缸炉烧饼、驴肉火烧、饸饹面', lat: null, lon: null },
            { name: '正定马家老鸡', category: '河北卤味', address: '石家庄市正定县正定古城', avgPrice: 40, signature: '卤鸡、卤味拼盘', lat: null, lon: null },
            { name: '红星包子铺', category: '石家庄小吃', address: '石家庄市桥西区', avgPrice: 25, signature: '猪肉包子、小米粥', lat: null, lon: null },
        ],
    },
    '太原': {
        spots: [
            { name: '晋祠', type: '历史类', address: '太原市晋源区晋祠镇', highlight: '宋代侍女像、难老泉、圣母殿', ticket: '门票参考 ¥80', lat: 37.7090, lon: 112.4416 },
            { name: '山西博物院', type: '人文类', address: '太原市万柏林区滨河西路北段13号', highlight: '晋魂陈列，晋侯鸟尊', ticket: '免费预约', lat: 37.8654, lon: 112.5311 },
            { name: '太原古县城', type: '历史类', address: '太原市晋源区太原古县城', highlight: '明代县城格局，十字街', ticket: '免费（部分景点收费）', lat: 37.7276, lon: 112.4861 },
            { name: '蒙山大佛', type: '历史类', address: '太原市晋源区罗城街道', highlight: '北齐摩崖大佛', ticket: '门票参考 ¥50', lat: 37.7827, lon: 112.4448 },
            { name: '汾河景区', type: '自然景观', address: '太原市万柏林区滨河东路', highlight: '城市滨河公园，汾河夜景', ticket: '免费', lat: null, lon: null },
        ],
        foods: [
            { name: '清和元（柳巷店）', category: '太原小吃', address: '太原市迎泽区柳巷', avgPrice: 40, signature: '头脑、烧麦、羊肉蒸饺', lat: 37.8702, lon: 112.5689 },
            { name: '郝刚刚羊杂割', category: '山西小吃', address: '太原市迎泽区', avgPrice: 25, signature: '羊杂割、饼子', lat: 37.8716, lon: 112.5677 },
            { name: '老太原菜馆', category: '晋菜', address: '太原市迎泽区', avgPrice: 80, signature: '过油肉、糖醋丸子、莜面栲栳栳', lat: null, lon: null },
            { name: '食品街', category: '小吃街', address: '太原市迎泽区钟楼街', avgPrice: 40, signature: '刀削面、碗托、莜面、灌肠', lat: null, lon: null },
        ],
    },
    '呼和浩特': {
        spots: [
            { name: '大召寺', type: '历史类', address: '呼和浩特市玉泉区大召前街', highlight: '明代藏传佛教寺院，银佛与壁画', ticket: '门票参考 ¥35', lat: null, lon: null },
            { name: '内蒙古博物院', type: '人文类', address: '呼和浩特市新城区新华东街27号', highlight: '草原文明与恐龙化石陈列', ticket: '免费', lat: 40.8416, lon: 111.7649 },
            { name: '昭君博物院', type: '历史类', address: '呼和浩特市玉泉区昭君路', highlight: '王昭君墓与匈奴文化', ticket: '免费', lat: 40.7086, lon: 111.6836 },
            { name: '哈素海', type: '自然景观', address: '呼和浩特市土默特左旗哈素海', highlight: '草原湖泊与湿地', ticket: '门票参考 ¥60', lat: 40.6061, lon: 110.9766 },
            { name: '老牛湾黄河大峡谷', type: '自然景观', address: '呼和浩特市清水河县老牛湾镇', highlight: '黄河与长城交汇的峡谷', ticket: '门票参考 ¥40', lat: null, lon: null },
        ],
        foods: [
            { name: '格日勒阿妈奶茶馆', category: '蒙餐', address: '呼和浩特市赛罕区', avgPrice: 70, signature: '奶茶、手把肉、奶皮', lat: null, lon: null },
            { name: '老绥元烧麦', category: '烧麦', address: '呼和浩特市玉泉区', avgPrice: 40, signature: '羊肉烧麦、砖茶', lat: null, lon: null },
            { name: '宽巷子美食街', category: '小吃街', address: '呼和浩特市回民区宽巷子', avgPrice: 40, signature: '羊杂碎、焙子、奶皮、稀果羹', lat: 40.8110, lon: 111.6578 },
            { name: '额尔敦传统涮', category: '涮羊肉', address: '呼和浩特市新城区', avgPrice: 110, signature: '铜锅涮羊肉、麻酱小料', lat: 40.8089, lon: 111.6618 },
        ],
    },
    '沈阳': {
        spots: [
            { name: '沈阳故宫', type: '历史类', address: '沈阳市沈河区沈阳路171号', highlight: '清朝初期皇宫，大政殿与十王亭', ticket: '门票参考 ¥50', lat: 41.7986, lon: 123.4557 },
            { name: '张氏帅府', type: '历史类', address: '沈阳市沈河区朝阳街少帅府巷46号', highlight: '张作霖、张学良故居，大青楼', ticket: '门票参考 ¥48', lat: null, lon: null },
            { name: '辽宁省博物馆', type: '人文类', address: '沈阳市浑南区智慧三街157号', highlight: '书画、辽代文物与缂丝', ticket: '免费', lat: 41.6780, lon: 123.4603 },
            { name: '北陵公园（清昭陵）', type: '历史类', address: '沈阳市皇姑区泰山路12号', highlight: '清太宗皇太极陵寝', ticket: '公园免费，陵寝参考 ¥36', lat: 41.8397, lon: 123.4284 },
            { name: '棋盘山风景区', type: '自然景观', address: '沈阳市浑南区棋盘山', highlight: '山水景区，秀湖与滑雪场', ticket: '门票参考 ¥30', lat: 41.9252, lon: 123.6742 },
        ],
        foods: [
            { name: '老边饺子（中街店）', category: '沈阳小吃', address: '沈阳市沈河区中街', avgPrice: 60, signature: '煸馅饺子、冰花煎饺', lat: 41.8018, lon: 123.4651 },
            { name: '马家烧麦', category: '清真小吃', address: '沈阳市沈河区', avgPrice: 50, signature: '牛肉烧麦、羊汤', lat: null, lon: null },
            { name: '西塔朝鲜族风情街', category: '美食街', address: '沈阳市和平区西塔街', avgPrice: 80, signature: '韩式烤肉、冷面、打糕', lat: null, lon: null },
            { name: '中街冰点城', category: '甜品', address: '沈阳市沈河区中街', avgPrice: 20, signature: '中街大果、奶昔、麻酱冰棍', lat: 41.8015, lon: 123.4570 },
        ],
    },
    '长春': {
        spots: [
            { name: '伪满皇宫博物院', type: '历史类', address: '长春市宽城区光复北路5号', highlight: '末代皇帝溥仪宫殿旧址', ticket: '门票参考 ¥70', lat: 43.9053, lon: 125.3488 },
            { name: '长影旧址博物馆', type: '人文类', address: '长春市朝阳区红旗街1118号', highlight: '新中国电影摇篮，老电影道具', ticket: '门票参考 ¥90', lat: 43.8637, lon: 125.2926 },
            { name: '净月潭国家森林公园', type: '自然景观', address: '长春市南关区净月大街5840号', highlight: '城市森林与湖潭', ticket: '门票参考 ¥30', lat: null, lon: null },
            { name: '吉林省博物院', type: '人文类', address: '长春市南关区永顺路1666号', highlight: '吉林历史与东北抗联陈列', ticket: '免费', lat: 43.7685, lon: 125.4326 },
            { name: '长春世界雕塑公园', type: '人文类', address: '长春市南关区人民大街9518号', highlight: '世界雕塑艺术园', ticket: '门票参考 ¥30', lat: 43.8228, lon: 125.3335 },
        ],
        foods: [
            { name: '元盛居', category: '火锅', address: '长春市朝阳区', avgPrice: 90, signature: '铜锅涮肉、芝麻烧饼', lat: null, lon: null },
            { name: '真不同酱肉', category: '东北菜', address: '长春市南关区', avgPrice: 70, signature: '酱肉、熏鸡、灌汤包', lat: null, lon: null },
            { name: '重庆路步行街小吃', category: '小吃街', address: '长春市朝阳区重庆路', avgPrice: 40, signature: '烤冷面、锅包肉、鸡汤豆腐串', lat: null, lon: null },
            { name: '鼎丰真', category: '老字号糕点', address: '长春市南关区大马路', avgPrice: 30, signature: '月饼、萨其马、京八件', lat: 43.8915, lon: 125.3227 },
        ],
    },
    '哈尔滨': {
        spots: [
            { name: '中央大街', type: '人文类', address: '哈尔滨市道里区中央大街', highlight: '欧式建筑步行街，面包石路面', ticket: '免费', lat: 45.7746, lon: 126.6187 },
            { name: '圣索菲亚教堂', type: '历史类', address: '哈尔滨市道里区透笼街88号', highlight: '拜占庭风格东正教堂', ticket: '门票参考 ¥20', lat: 45.7701, lon: 126.6272 },
            { name: '哈尔滨冰雪大世界', type: '其他', address: '哈尔滨市松北区太阳岛西侧', highlight: '冬季冰雪主题乐园，冰雕雪塑', ticket: '门票参考 ¥328（冬季开放）', lat: 45.7775, lon: 126.5633 },
            { name: '东北虎林园', type: '其他', address: '哈尔滨市松北区松北街88号', highlight: '东北虎观赏与科普', ticket: '门票参考 ¥90', lat: 45.8171, lon: 126.6025 },
            { name: '太阳岛风景区', type: '自然景观', address: '哈尔滨市松北区警备路3号', highlight: '松花江江心岛，夏季避暑', ticket: '免费', lat: null, lon: null },
        ],
        foods: [
            { name: '老厨家（中央大街店）', category: '东北菜', address: '哈尔滨市道里区中央大街', avgPrice: 80, signature: '锅包肉、俄式西餐、大列巴', lat: 45.7319, lon: 126.6440 },
            { name: '马迭尔冰棍', category: '冷饮', address: '哈尔滨市道里区中央大街89号', avgPrice: 15, signature: '原味冰棍、酸奶', lat: null, lon: null },
            { name: '华梅西餐厅', category: '俄式西餐', address: '哈尔滨市道里区中央大街112号', avgPrice: 110, signature: '红菜汤、罐焖牛肉、大马哈鱼', lat: null, lon: null },
            { name: '师大夜市', category: '小吃街', address: '哈尔滨市南岗区和兴路', avgPrice: 40, signature: '烤冷面、铁板鱿鱼、锅包肉', lat: 45.7261, lon: 126.6227 },
        ],
    },
    '南京': {
        spots: [
            { name: '中山陵', type: '历史类', address: '南京市玄武区石象路7号', highlight: '孙中山陵寝，钟山风景区', ticket: '免费预约', lat: 32.0593, lon: 118.8535 },
            { name: '侵华日军南京大屠杀遇难同胞纪念馆', type: '历史类', address: '南京市建邺区水西门大街418号', highlight: '国家公祭地，史料陈列', ticket: '免费预约', lat: 32.0357, lon: 118.7429 },
            { name: '南京博物院', type: '人文类', address: '南京市玄武区中山东路321号', highlight: '一院六馆，历史与艺术馆藏', ticket: '免费预约', lat: 32.0408, lon: 118.8245 },
            { name: '夫子庙秦淮风光带', type: '人文类', address: '南京市秦淮区贡院街', highlight: '十里秦淮，江南贡院与灯会', ticket: '免费', lat: null, lon: null },
            { name: '玄武湖公园', type: '自然景观', address: '南京市玄武区玄武巷1号', highlight: '城市湖泊，环湖步道与明城墙', ticket: '免费', lat: 32.0728, lon: 118.8002 },
        ],
        foods: [
            { name: '南京大牌档（夫子庙店）', category: '金陵菜', address: '南京市秦淮区夫子庙商圈', avgPrice: 85, signature: '盐水鸭、民国美龄粥、糖芋苗', lat: null, lon: null },
            { name: '韩复兴（中山北路店）', category: '金陵菜·熟食', address: '南京市鼓楼区中山北路105号', avgPrice: 60, signature: '盐水鸭、桂花鸭、鸭油烧饼', lat: null, lon: null },
            { name: '鸡鸣汤包（老门东店）', category: '小吃', address: '南京市秦淮区老门东历史街区', avgPrice: 35, signature: '鸡汁汤包、鸭血粉丝汤', lat: 32.0449, lon: 118.8217 },
            { name: '狮子桥美食街', category: '小吃街', address: '南京市鼓楼区湖南路', avgPrice: 50, signature: '鸭血粉丝汤、小笼包、赤豆元宵', lat: 32.0676, lon: 118.7779 },
        ],
    },
    '杭州': {
        spots: [
            { name: '西湖', type: '自然景观', address: '杭州市西湖区龙井路1号', highlight: '世界文化遗产湖泊，苏堤春晓与断桥', ticket: '免费', lat: 30.2437, lon: 120.1432 },
            { name: '灵隐飞来峰', type: '历史类', address: '杭州市西湖区法云弄1号', highlight: '千年古刹与五代石窟造像', ticket: '参考 ¥75（飞来峰+灵隐）', lat: null, lon: null },
            { name: '浙江省博物馆之江馆', type: '人文类', address: '杭州市西湖区之江文化中心', highlight: '浙江历史通史与宋韵文化', ticket: '免费预约', lat: 30.1586, lon: 120.1016 },
            { name: '河坊街', type: '人文类', address: '杭州市上城区河坊街', highlight: '南宋古街，胡庆余堂与老字号', ticket: '免费', lat: 30.2401, lon: 120.1695 },
            { name: '西溪国家湿地公园', type: '自然景观', address: '杭州市西湖区天目山路518号', highlight: '城市湿地，芦苇与摇橹船', ticket: '门票参考 ¥80', lat: 30.2640, lon: 120.0674 },
            { name: '京杭大运河杭州段', type: '历史类', address: '杭州市拱墅区桥西历史街区', highlight: '运河遗产，拱宸桥与刀剪剑博物馆', ticket: '免费（游船另计）', lat: null, lon: null },
        ],
        foods: [
            { name: '楼外楼（孤山路店）', category: '杭帮菜', address: '杭州市西湖区孤山路30号（西泠桥畔）', avgPrice: 120, signature: '西湖醋鱼、东坡肉、龙井虾仁', lat: 30.2504, lon: 120.1408 },
            { name: '知味观（湖滨总店）', category: '杭帮菜·小吃', address: '杭州市上城区仁和路83号', avgPrice: 60, signature: '鲜肉小笼、猫耳朵、片儿川', lat: 30.2526, lon: 120.1635 },
            { name: '新白鹿餐厅（湖滨银泰in77店）', category: '杭帮菜', address: '杭州市上城区延安路258号湖滨银泰in77 C区3楼', avgPrice: 75, signature: '糖醋排骨、蛋黄鸡翅、东坡肉', lat: 30.2526, lon: 120.1638 },
            { name: '绿茶餐厅（龙井路总店）', category: '杭帮菜·融合菜', address: '杭州市西湖区龙井路83号', avgPrice: 85, signature: '绿茶烤鸡、面包诱惑、龙井虾仁', lat: 30.2325, lon: 120.1236 },
            { name: '山外山（玉泉店）', category: '杭帮菜', address: '杭州市西湖区玉泉路8号', avgPrice: 150, signature: '宋嫂鱼羹、干炸响铃、东坡肉', lat: 30.2462, lon: 120.1258 },
            { name: '杭州酒家（延安路店）', category: '杭帮菜', address: '杭州市上城区延安路205号', avgPrice: 95, signature: '叫花鸡、东坡肉、西湖醋鱼', lat: 30.2518, lon: 120.1640 },
            { name: '湖畔居茶楼（湖滨店）', category: '茶馆·茶点', address: '杭州市上城区圣塘景区1号', avgPrice: 120, signature: '西湖龙井、西湖茶点', lat: null, lon: null },
            { name: '胜利河美食街', category: '小吃街', address: '杭州市拱墅区胜利河畔', avgPrice: 60, signature: '夜宵排档、小龙虾、杭帮小炒', lat: 30.2975, lon: 120.1570 },
        ],
    },
    '合肥': {
        spots: [
            { name: '包公园', type: '历史类', address: '合肥市包河区芜湖路72号', highlight: '包公祠、清风阁、浮庄，纪念包拯的古典园林', ticket: '联票参考 ¥50', lat: 31.8583, lon: 117.2938 },
            { name: '李鸿章故居', type: '历史类', address: '合肥市庐阳区淮河路步行街中段', highlight: '晚清名臣李鸿章故居陈列', ticket: '门票参考 ¥20', lat: 31.8646, lon: 117.2912 },
            { name: '三河古镇', type: '历史类', address: '合肥市肥西县三河镇', highlight: '巢湖之滨的水乡古镇，八古景观', ticket: '免费（部分景点联票）', lat: 31.5222, lon: 117.2346 },
            { name: '安徽博物院（新馆）', type: '人文类', address: '合肥市蜀山区怀宁路268号', highlight: '徽州古建筑、安徽文明史陈列', ticket: '免费预约', lat: 31.8021, lon: 117.2201 },
            { name: '逍遥津公园', type: '自然景观', address: '合肥市庐阳区寿春路16号', highlight: '三国古战场遗址公园，张辽衣冠冢', ticket: '免费', lat: 31.8691, lon: 117.2946 },
            { name: '巢湖姥山岛', type: '自然景观', address: '合肥市巢湖市中庙街道', highlight: '巢湖湖心岛，文峰塔与湖景', ticket: '参考 ¥60（含船票）', lat: null, lon: null },
            { name: '合肥融创乐园', type: '其他', address: '合肥市包河区庐州大道', highlight: '主题乐园，过山车与亲子项目', ticket: '门票参考 ¥230', lat: 31.6965, lon: 117.3059 },
        ],
        foods: [
            { name: '罍街', category: '特色美食街', address: '合肥市包河区宁国路与水阳江路交口', avgPrice: 50, signature: '三河米饺、庐州烤鸭、下塘烧饼、合肥小吃', lat: 31.8214, lon: 117.2941 },
            { name: '宁国路龙虾美食街', category: '小吃街', address: '合肥市包河区宁国路', avgPrice: 90, signature: '合肥小龙虾、烧烤、夜宵排档', lat: null, lon: null },
            { name: '庐州烤鸭店（宿州路店）', category: '徽菜·烤鸭', address: '合肥市庐阳区宿州路', avgPrice: 60, signature: '庐州烤鸭、鸭油烧饼、赤豆糊', lat: null, lon: null },
            { name: '老乡鸡（旗舰店）', category: '徽菜快餐', address: '合肥市蜀山区', avgPrice: 30, signature: '肥西老母鸡汤、蒸鸡、农家小炒', lat: 31.8383, lon: 117.2661 },
            { name: '同庆楼（合肥店）', category: '徽菜', address: '合肥市庐阳区', avgPrice: 100, signature: '臭鳜鱼、毛豆腐、徽州一品锅', lat: 31.7783, lon: 117.2250 },
        ],
    },
    '福州': {
        spots: [
            { name: '三坊七巷', type: '历史类', address: '福州市鼓楼区南后街', highlight: '明清古街坊，林则徐纪念馆与名人故居', ticket: '免费（部分场馆收费）', lat: 26.0825, lon: 119.2964 },
            { name: '福建博物院', type: '人文类', address: '福州市鼓楼区湖头街96号', highlight: '闽越文化、船政与福建戏曲', ticket: '免费', lat: null, lon: null },
            { name: '鼓山', type: '自然景观', address: '福州市晋安区鼓山镇', highlight: '涌泉寺与摩崖石刻，登山步道', ticket: '免费（索道另计）', lat: 26.0533, lon: 119.3751 },
            { name: '烟台山历史风貌区', type: '历史类', address: '福州市仓山区烟台山', highlight: '近代领事馆与洋楼建筑群', ticket: '免费', lat: null, lon: null },
            { name: '福州国家森林公园', type: '自然景观', address: '福州市晋安区新店镇', highlight: '城市森林与千年古榕', ticket: '免费', lat: 26.1620, lon: 119.2805 },
        ],
        foods: [
            { name: '聚春园（东街口店）', category: '闽菜', address: '福州市鼓楼区八一七北路', avgPrice: 120, signature: '佛跳墙、荔枝肉、鸡汤汆海蚌', lat: 26.1169, lon: 119.5742 },
            { name: '同利肉燕老铺', category: '福州小吃', address: '福州市鼓楼区南后街', avgPrice: 25, signature: '肉燕、燕皮', lat: null, lon: null },
            { name: '永和鱼丸', category: '福州小吃', address: '福州市鼓楼区南后街', avgPrice: 25, signature: '鱼丸、鱼滑', lat: null, lon: null },
            { name: '达明美食街', category: '小吃街', address: '福州市鼓楼区达明路', avgPrice: 50, signature: '锅边糊、海蛎煎、捞化', lat: 26.0874, lon: 119.2958 },
        ],
    },
    '南昌': {
        spots: [
            { name: '滕王阁', type: '历史类', address: '南昌市东湖区仿古街58号', highlight: '江南三大名楼，赣江夜景', ticket: '门票参考 ¥50', lat: 28.6807, lon: 115.8805 },
            { name: '八一起义纪念馆', type: '历史类', address: '南昌市西湖区中山路380号', highlight: '南昌起义总指挥部旧址', ticket: '免费预约', lat: 28.6747, lon: 115.8895 },
            { name: '江西省博物馆', type: '人文类', address: '南昌市红谷滩区赣江北大道698号', highlight: '江西古代文明与海昏侯文物', ticket: '免费', lat: 28.6771, lon: 115.8801 },
            { name: '梅岭国家森林公园', type: '自然景观', address: '南昌市新建区梅岭', highlight: '城市后花园，洪崖丹井', ticket: '免费', lat: 28.7684, lon: 115.7379 },
            { name: '万寿宫历史文化街区', type: '人文类', address: '南昌市西湖区翠花街', highlight: '赣派建筑与老城记忆', ticket: '免费', lat: 28.6740, lon: 115.8868 },
        ],
        foods: [
            { name: '南昌拌粉瓦罐汤（子固路老店）', category: '南昌小吃', address: '南昌市东湖区子固路', avgPrice: 20, signature: '南昌拌粉、瓦罐汤', lat: null, lon: null },
            { name: '柴米油盐（绳金塔店）', category: '赣菜', address: '南昌市西湖区绳金塔街', avgPrice: 80, signature: '藜蒿炒腊肉、南昌炒粉、瓦罐汤', lat: 28.6710, lon: 115.8885 },
            { name: '绳金塔美食街', category: '小吃街', address: '南昌市西湖区绳金塔街', avgPrice: 50, signature: '瓦罐汤、白糖糕、拌粉', lat: 28.6608, lon: 115.8998 },
            { name: '珠宝街小吃街', category: '小吃街', address: '南昌市西湖区珠宝街', avgPrice: 30, signature: '糊羹、拌粉、水煮', lat: 28.6745, lon: 115.8900 },
        ],
    },
    '济南': {
        spots: [
            { name: '趵突泉', type: '自然景观', address: '济南市历下区趵突泉南路1号', highlight: '天下第一泉，漱玉泉与李清照纪念堂', ticket: '门票参考 ¥40', lat: 36.6595, lon: 117.0075 },
            { name: '大明湖', type: '自然景观', address: '济南市历下区大明湖路271号', highlight: '泉城湖泊，超然楼与历下亭', ticket: '免费', lat: 36.6760, lon: 117.0235 },
            { name: '山东博物馆', type: '人文类', address: '济南市历下区经十路11899号', highlight: '齐鲁文化、甲骨与汉画像石', ticket: '免费', lat: 36.6528, lon: 117.0997 },
            { name: '芙蓉街', type: '人文类', address: '济南市历下区芙蓉街', highlight: '老城泉水街区与小吃街', ticket: '免费', lat: 36.6668, lon: 117.0239 },
            { name: '千佛山', type: '自然景观', address: '济南市历下区经十一路18号', highlight: '城市山景与兴国禅寺', ticket: '门票参考 ¥30', lat: 36.6460, lon: 117.0310 },
        ],
        foods: [
            { name: '超意兴（把子肉）', category: '济南小吃', address: '济南市历下区', avgPrice: 20, signature: '把子肉、四喜丸子、米饭', lat: null, lon: null },
            { name: '草包包子铺（普利街店）', category: '济南小吃', address: '济南市市中区普利街', avgPrice: 35, signature: '猪肉灌汤包、甜沫', lat: null, lon: null },
            { name: '芙蓉街小吃', category: '小吃街', address: '济南市历下区芙蓉街', avgPrice: 40, signature: '油旋、甜沫、把子肉、烤鱿鱼', lat: null, lon: null },
            { name: '春江饭店', category: '鲁菜', address: '济南市市中区', avgPrice: 90, signature: '九转大肠、糖醋鲤鱼、爆炒腰花', lat: null, lon: null },
        ],
    },
    '郑州': {
        spots: [
            { name: '河南博物院', type: '人文类', address: '郑州市金水区农业路8号', highlight: '妇好鸮尊、贾湖骨笛、华夏古乐', ticket: '免费预约', lat: 34.7882, lon: 113.6721 },
            { name: '少林寺', type: '历史类', address: '郑州市登封市嵩山少林寺', highlight: '禅宗祖庭与塔林', ticket: '门票参考 ¥80', lat: null, lon: null },
            { name: '只有河南·戏剧幻城', type: '其他', address: '郑州市中牟县', highlight: '沉浸式戏剧主题园区', ticket: '门票参考 ¥290', lat: 34.7991, lon: 113.9998 },
            { name: '黄河风景名胜区', type: '自然景观', address: '郑州市惠济区江山路黄河南岸', highlight: '炎黄二帝塑像与母亲河', ticket: '门票参考 ¥60', lat: null, lon: null },
            { name: '郑州商都遗址博物院', type: '人文类', address: '郑州市管城回族区东大街', highlight: '商代都城遗址与青铜器', ticket: '免费', lat: 34.7465, lon: 113.6868 },
        ],
        foods: [
            { name: '合记烩面（人民路店）', category: '河南烩面', address: '郑州市金水区人民路', avgPrice: 40, signature: '羊肉烩面、小菜', lat: 34.7581, lon: 113.6751 },
            { name: '方中山胡辣汤（顺河路店）', category: '河南小吃', address: '郑州市管城回族区顺河路', avgPrice: 20, signature: '胡辣汤、油饼、水煎包', lat: 34.7600, lon: 113.6825 },
            { name: '葛记焖饼', category: '郑州小吃', address: '郑州市中原区', avgPrice: 35, signature: '坛子肉焖饼、绿豆汤', lat: null, lon: null },
            { name: '德化街步行街', category: '小吃街', address: '郑州市二七区德化街', avgPrice: 40, signature: '烩面、胡辣汤、蒸饺', lat: 34.7480, lon: 113.6667 },
        ],
    },
    '武汉': {
        spots: [
            { name: '黄鹤楼', type: '历史类', address: '武汉市武昌区蛇山西山坡特1号', highlight: '江南名楼，俯瞰长江大桥', ticket: '门票参考 ¥70', lat: 30.5446, lon: 114.3025 },
            { name: '湖北省博物馆', type: '人文类', address: '武汉市武昌区东湖路160号', highlight: '曾侯乙编钟、越王勾践剑', ticket: '免费预约', lat: 30.5614, lon: 114.3653 },
            { name: '东湖生态旅游风景区', type: '自然景观', address: '武汉市武昌区沿湖大道16号', highlight: '城市大湖，绿道骑行', ticket: '免费（磨山等景区另计）', lat: 30.5494, lon: 114.4142 },
            { name: '户部巷', type: '人文类', address: '武汉市武昌区自由路', highlight: '汉味小吃街', ticket: '免费', lat: 30.5473, lon: 114.2981 },
            { name: '武汉长江大桥', type: '历史类', address: '武汉市汉阳区与武昌区之间', highlight: '万里长江第一桥', ticket: '免费', lat: 30.5502, lon: 114.2874 },
        ],
        foods: [
            { name: '蔡林记（户部巷店）', category: '武汉小吃', address: '武汉市武昌区户部巷', avgPrice: 20, signature: '热干面、三鲜豆皮', lat: 30.5239, lon: 114.3628 },
            { name: '老通城（吉庆街店）', category: '武汉小吃', address: '武汉市江岸区吉庆街', avgPrice: 40, signature: '豆皮、汤包、瓦罐汤', lat: null, lon: null },
            { name: '湖锦酒楼', category: '鄂菜', address: '武汉市江汉区', avgPrice: 100, signature: '清蒸武昌鱼、排骨藕汤', lat: null, lon: null },
            { name: '吉庆街', category: '小吃街', address: '武汉市江岸区吉庆街', avgPrice: 60, signature: '热干面、鸭脖、小龙虾、面窝', lat: 30.5850, lon: 114.2918 },
        ],
    },
    '长沙': {
        spots: [
            { name: '岳麓山', type: '自然景观', address: '长沙市岳麓区登高路58号', highlight: '爱晚亭、麓山寺与观景台', ticket: '免费（岳麓书院参考 ¥40）', lat: 28.1875, lon: 112.9363 },
            { name: '橘子洲', type: '自然景观', address: '长沙市岳麓区橘子洲头', highlight: '湘江洲岛与青年毛泽东艺术雕像', ticket: '免费', lat: 28.1952, lon: 112.9623 },
            { name: '湖南博物院', type: '人文类', address: '长沙市开福区东风路50号', highlight: '马王堆汉墓陈列、辛追夫人', ticket: '免费预约', lat: null, lon: null },
            { name: '太平老街', type: '人文类', address: '长沙市天心区太平街', highlight: '老城街区与贾谊故居', ticket: '免费', lat: null, lon: null },
            { name: '岳麓书院', type: '历史类', address: '长沙市岳麓区麓山南路', highlight: '千年学府，中国四大书院之一', ticket: '门票参考 ¥40', lat: 28.1804, lon: 112.9406 },
        ],
        foods: [
            { name: '火宫殿（坡子街总店）', category: '湘菜·小吃', address: '长沙市天心区坡子街', avgPrice: 60, signature: '臭豆腐、糖油粑粑、龙脂猪血', lat: null, lon: null },
            { name: '文和友老长沙龙虾馆', category: '湘菜', address: '长沙市天心区', avgPrice: 120, signature: '口味虾、油爆虾', lat: null, lon: null },
            { name: '壹盏灯（蚂蚁工房店）', category: '湘菜', address: '长沙市芙蓉区', avgPrice: 70, signature: '酸萝卜牛百叶、小炒黄牛肉', lat: null, lon: null },
            { name: '坡子街', category: '小吃街', address: '长沙市天心区坡子街', avgPrice: 50, signature: '臭豆腐、糖油粑粑、口味虾', lat: 28.1902, lon: 112.9740 },
        ],
    },
    '广州': {
        spots: [
            { name: '陈家祠', type: '历史类', address: '广州市荔湾区中山七路恩龙里34号', highlight: '岭南宗祠建筑，砖雕木雕灰塑', ticket: '门票参考 ¥10', lat: 23.1271, lon: 113.2455 },
            { name: '沙面岛', type: '历史类', address: '广州市荔湾区沙面大街', highlight: '欧陆风情建筑群，珠江畔', ticket: '免费', lat: 23.1085, lon: 113.2435 },
            { name: '广东省博物馆', type: '人文类', address: '广州市天河区珠江东路2号', highlight: '岭南文化与潮州木雕', ticket: '免费预约', lat: 23.1148, lon: 113.3268 },
            { name: '广州塔', type: '其他', address: '广州市海珠区阅江西路222号', highlight: '城市地标观景塔，珠江夜景', ticket: '门票参考 ¥150', lat: 23.0430, lon: 113.3660 },
            { name: '白云山', type: '自然景观', address: '广州市白云区广园中路801号', highlight: '羊城第一秀，摩星岭', ticket: '门票参考 ¥5', lat: 23.1702, lon: 113.5703 },
        ],
        foods: [
            { name: '广州酒家（文昌总店）', category: '粤菜', address: '广州市荔湾区文昌南路2号', avgPrice: 120, signature: '早茶、文昌鸡、虾饺', lat: 23.0950, lon: 113.4489 },
            { name: '陶陶居（第十甫路总店）', category: '粤菜·茶点', address: '广州市荔湾区第十甫路20号', avgPrice: 100, signature: '虾饺、烧卖、叉烧酥', lat: 23.1134, lon: 113.2424 },
            { name: '银记肠粉店', category: '广州小吃', address: '广州市荔湾区', avgPrice: 25, signature: '布拉肠粉、艇仔粥', lat: 23.1201, lon: 113.3114 },
            { name: '上下九步行街', category: '小吃街', address: '广州市荔湾区上下九', avgPrice: 50, signature: '肠粉、双皮奶、牛杂、云吞面', lat: 23.1150, lon: 113.2481 },
        ],
    },
    '南宁': {
        spots: [
            { name: '青秀山风景区', type: '自然景观', address: '南宁市青秀区凤岭南路6号', highlight: '城市绿肺，兰园与龙象塔', ticket: '门票参考 ¥20', lat: 22.7848, lon: 108.3932 },
            { name: '广西民族博物馆', type: '人文类', address: '南宁市青秀区青环路11号', highlight: '铜鼓与广西民族文化', ticket: '免费', lat: 22.7745, lon: 108.4017 },
            { name: '三街两巷历史文化街区', type: '历史类', address: '南宁市兴宁区', highlight: '骑楼老街与南宁老城记忆', ticket: '免费', lat: null, lon: null },
            { name: '南宁方特东盟神画', type: '其他', address: '南宁市青秀区青环路66号', highlight: '东盟文化主题乐园', ticket: '门票参考 ¥299', lat: null, lon: null },
            { name: '南湖公园', type: '自然景观', address: '南宁市青秀区双拥路', highlight: '城市湖泊公园', ticket: '免费', lat: 22.8109, lon: 108.3524 },
        ],
        foods: [
            { name: '复记老友粉', category: '南宁小吃', address: '南宁市兴宁区', avgPrice: 20, signature: '老友粉、老友面', lat: null, lon: null },
            { name: '中山路美食街', category: '小吃街', address: '南宁市兴宁区中山路', avgPrice: 50, signature: '老友粉、酸嘢、烤生蚝', lat: 22.8112, lon: 108.3228 },
            { name: '甘家界牌柠檬鸭', category: '桂菜', address: '南宁市青秀区', avgPrice: 80, signature: '柠檬鸭、酸笋炒牛肉', lat: 22.8143, lon: 108.3476 },
            { name: '建政路夜市', category: '小吃街', address: '南宁市青秀区建政路', avgPrice: 40, signature: '卷筒粉、螺蛳粉、糖水', lat: 22.8220, lon: 108.3376 },
        ],
    },
    '海口': {
        spots: [
            { name: '骑楼老街', type: '历史类', address: '海口市龙华区中山路', highlight: '南洋骑楼建筑群', ticket: '免费', lat: null, lon: null },
            { name: '雷琼海口火山群世界地质公园', type: '自然景观', address: '海口市秀英区石山镇', highlight: '火山口地貌与熔岩隧道', ticket: '门票参考 ¥60', lat: null, lon: null },
            { name: '海南省博物馆', type: '人文类', address: '海口市琼山区国兴大道68号', highlight: '海南历史与海洋文化', ticket: '免费', lat: 20.0152, lon: 110.3790 },
            { name: '假日海滩', type: '自然景观', address: '海口市秀英区滨海大道', highlight: '城市海滩与椰林', ticket: '免费', lat: 20.0364, lon: 110.2380 },
            { name: '观澜湖华谊冯小刚电影公社', type: '其他', address: '海口市龙华区羊山大道', highlight: '电影主题街区', ticket: '门票参考 ¥98', lat: null, lon: null },
        ],
        foods: [
            { name: '海口骑楼小吃街', category: '小吃街', address: '海口市龙华区大同路', avgPrice: 40, signature: '海南粉、清补凉、椰子饭', lat: null, lon: null },
            { name: '琼菜坊', category: '琼菜', address: '海口市龙华区', avgPrice: 80, signature: '文昌鸡、加积鸭、东山羊', lat: null, lon: null },
            { name: '亚妹正宗海南粉', category: '海南小吃', address: '海口市龙华区', avgPrice: 20, signature: '海南粉、抱罗粉', lat: null, lon: null },
            { name: '泰龙城小吃街', category: '小吃街', address: '海口市龙华区', avgPrice: 40, signature: '清补凉、海鲜烧烤', lat: 20.0365, lon: 110.3383 },
        ],
    },
    '成都': {
        spots: [
            { name: '成都大熊猫繁育研究基地', type: '其他', address: '成都市成华区熊猫大道1375号', highlight: '大熊猫幼崽别墅、月亮产房', ticket: '门票参考 ¥55', lat: 30.7408, lon: 104.1382 },
            { name: '武侯祠', type: '历史类', address: '成都市武侯区武侯祠大街231号', highlight: '三国文化圣地，红墙竹影', ticket: '门票参考 ¥50', lat: 30.6459, lon: 104.0479 },
            { name: '杜甫草堂', type: '历史类', address: '成都市青羊区青华路37号', highlight: '诗圣故居与川西园林', ticket: '门票参考 ¥50', lat: 30.6603, lon: 104.0287 },
            { name: '四川博物院', type: '人文类', address: '成都市青羊区浣花南路251号', highlight: '巴蜀青铜器与张大千书画', ticket: '免费', lat: 30.6607, lon: 104.0341 },
            { name: '宽窄巷子', type: '人文类', address: '成都市青羊区金河路口', highlight: '清代街巷与老成都院落', ticket: '免费', lat: 30.6636, lon: 104.0535 },
            { name: '人民公园鹤鸣茶社', type: '人文类', address: '成都市青羊区少城路12号', highlight: '百年茶馆与盖碗茶', ticket: '免费入园', lat: 30.6569, lon: 104.0583 },
        ],
        foods: [
            { name: '小龙坎老火锅（春熙路店）', category: '火锅', address: '成都市锦江区春熙路商圈', avgPrice: 110, signature: '鲜毛肚、鸭肠、牛油锅底', lat: 30.5224, lon: 104.0552 },
            { name: '蜀大侠火锅（春熙路店）', category: '火锅', address: '成都市锦江区春熙路商圈', avgPrice: 105, signature: '一帅九将、太极牛肉、冰川鹅肠', lat: 30.6673, lon: 104.0679 },
            { name: '陈麻婆豆腐（骡马市店）', category: '川菜', address: '成都市青羊区西玉龙街197号', avgPrice: 55, signature: '麻婆豆腐、夫妻肺片、宫保鸡丁', lat: 30.6645, lon: 104.0691 },
            { name: '钟水饺（提督街总店）', category: '小吃', address: '成都市青羊区提督街', avgPrice: 35, signature: '钟水饺、龙抄手、甜水面', lat: 30.6679, lon: 104.1005 },
            { name: '鹤鸣茶社', category: '茶馆', address: '成都市青羊区少城路12号人民公园内', avgPrice: 30, signature: '盖碗茶、采耳、竹椅慢坐', lat: 30.6569, lon: 104.0583 },
            { name: '建设巷小吃街', category: '小吃街', address: '成都市成华区建设巷', avgPrice: 40, signature: '烤脑花、蛋烘糕、钵钵鸡', lat: 30.0665, lon: 103.8574 },
        ],
    },
    '贵阳': {
        spots: [
            { name: '甲秀楼', type: '历史类', address: '贵阳市南明区翠微巷8号', highlight: '明代楼阁，南明河地标', ticket: '免费', lat: 26.5714, lon: 106.7197 },
            { name: '贵州省博物馆', type: '人文类', address: '贵阳市观山湖区林城东路107号', highlight: '民族服饰与贵州历史', ticket: '免费', lat: 26.6476, lon: 106.6426 },
            { name: '青岩古镇', type: '历史类', address: '贵阳市花溪区青岩镇', highlight: '明清军事古镇，石板街与城墙', ticket: '门票参考 ¥10', lat: 26.3304, lon: 106.6862 },
            { name: '黔灵山公园', type: '自然景观', address: '贵阳市云岩区枣山路187号', highlight: '城市山林与野生猕猴', ticket: '门票参考 ¥5', lat: 26.5980, lon: 106.6928 },
            { name: '天河潭', type: '自然景观', address: '贵阳市花溪区石板镇', highlight: '喀斯特水洞与瀑布', ticket: '门票参考 ¥50', lat: 26.4441, lon: 106.5811 },
        ],
        foods: [
            { name: '丝恋丝娃娃（花果园店）', category: '贵阳小吃', address: '贵阳市南明区花果园', avgPrice: 40, signature: '丝娃娃、恋爱豆腐果', lat: null, lon: null },
            { name: '老凯俚酸汤鱼', category: '黔菜', address: '贵阳市观山湖区', avgPrice: 90, signature: '酸汤鱼、苗家酸汤', lat: 26.5766, lon: 106.7254 },
            { name: '蔡家街肠旺面', category: '贵阳小吃', address: '贵阳市云岩区蔡家街', avgPrice: 20, signature: '肠旺面、脆哨', lat: null, lon: null },
            { name: '二七路小吃街', category: '小吃街', address: '贵阳市南明区二七路', avgPrice: 40, signature: '烤米皮、豆腐圆子、丝娃娃', lat: 26.5575, lon: 106.7074 },
        ],
    },
    '昆明': {
        spots: [
            { name: '滇池', type: '自然景观', address: '昆明市西山区滇池路', highlight: '高原湖泊，海埂大坝观鸥', ticket: '免费', lat: 24.8436, lon: 102.6929 },
            { name: '石林风景区', type: '自然景观', address: '昆明市石林彝族自治县石林镇', highlight: '世界自然遗产喀斯特石林', ticket: '门票参考 ¥130', lat: 24.8134, lon: 103.3245 },
            { name: '云南省博物馆', type: '人文类', address: '昆明市官渡区广福路6393号', highlight: '古滇国青铜器与云南历史', ticket: '免费', lat: 24.9493, lon: 102.7537 },
            { name: '翠湖公园', type: '自然景观', address: '昆明市五华区翠湖南路67号', highlight: '城市湖泊，冬季红嘴鸥', ticket: '免费', lat: 25.0485, lon: 102.7040 },
            { name: '云南陆军讲武堂历史博物馆', type: '历史类', address: '昆明市五华区翠湖西路22号', highlight: '近代军校旧址，黄色回廊建筑', ticket: '免费', lat: 25.0478, lon: 102.7004 },
            { name: '昆明老街', type: '人文类', address: '昆明市五华区光华街', highlight: '老城街区与马家大院', ticket: '免费', lat: 25.0398, lon: 102.7080 },
        ],
        foods: [
            { name: '建新园（宝善街店）', category: '云南米线', address: '昆明市五华区宝善街', avgPrice: 25, signature: '过桥米线、凉米线', lat: 25.0313, lon: 102.7198 },
            { name: '福照楼（文明街店）', category: '滇菜', address: '昆明市五华区文明街', avgPrice: 90, signature: '汽锅鸡、火瓢牛肉', lat: 25.0205, lon: 102.7207 },
            { name: '篆新农贸市场', category: '小吃市场', address: '昆明市五华区篆新', avgPrice: 30, signature: '烧饵块、豆花米线、鲜花饼', lat: 25.0368, lon: 102.6922 },
            { name: '南强街巷', category: '小吃街', address: '昆明市五华区南强街', avgPrice: 50, signature: '烤豆腐、米线、玫瑰凉糕', lat: null, lon: null },
        ],
    },
    '拉萨': {
        spots: [
            { name: '布达拉宫', type: '历史类', address: '拉萨市城关区北京中路35号', highlight: '世界文化遗产，红宫白宫', ticket: '门票参考 ¥200（旺季需预约）', lat: 29.6578, lon: 91.1172 },
            { name: '大昭寺', type: '历史类', address: '拉萨市城关区八廓西街', highlight: '藏传佛教圣地，释迦牟尼十二岁等身像', ticket: '门票参考 ¥85', lat: 29.6530, lon: 91.1318 },
            { name: '八廓街', type: '人文类', address: '拉萨市城关区八廓街', highlight: '转经道与藏式老街', ticket: '免费', lat: 29.6533, lon: 91.1325 },
            { name: '西藏博物馆', type: '人文类', address: '拉萨市城关区民族南路', highlight: '西藏历史与唐卡文物', ticket: '免费', lat: 29.6480, lon: 91.1120 },
            { name: '纳木错', type: '自然景观', address: '拉萨市当雄县纳木错', highlight: '高原圣湖，念青唐古拉山', ticket: '门票参考 ¥120（远郊一日）', lat: 30.7180, lon: 90.6020 },
        ],
        foods: [
            { name: '光明港琼甜茶馆', category: '藏式甜茶', address: '拉萨市城关区', avgPrice: 15, signature: '甜茶、藏面', lat: null, lon: null },
            { name: '玛吉阿米', category: '藏餐', address: '拉萨市城关区八廓街', avgPrice: 100, signature: '藏式烤羊排、酥油茶、糌粑', lat: null, lon: null },
            { name: '雪域餐厅', category: '藏餐', address: '拉萨市城关区', avgPrice: 80, signature: '牦牛肉、藏式套餐', lat: null, lon: null },
            { name: '八廓街小吃', category: '小吃街', address: '拉萨市城关区八廓街', avgPrice: 30, signature: '炸土豆、牦牛酸奶、青稞饼', lat: null, lon: null },
        ],
    },
    '西安': {
        spots: [
            { name: '秦始皇兵马俑博物馆', type: '历史类', address: '西安市临潼区秦陵北路', highlight: '世界第八大奇迹，一至三号坑', ticket: '门票参考 ¥120', lat: 34.3859, lon: 109.2801 },
            { name: '大雁塔', type: '历史类', address: '西安市雁塔区雁塔南路', highlight: '唐代佛塔，玄奘译经处', ticket: '门票参考 ¥40（登塔另计）', lat: 34.2182, lon: 108.9641 },
            { name: '陕西历史博物馆', type: '人文类', address: '西安市雁塔区小寨东路91号', highlight: '周秦汉唐文物，何家村窖藏', ticket: '免费预约', lat: 34.2242, lon: 108.9550 },
            { name: '西安城墙', type: '历史类', address: '西安市碑林区南大街', highlight: '明代城墙，永宁门与骑行', ticket: '门票参考 ¥54', lat: 34.2767, lon: 108.9472 },
            { name: '华山', type: '自然景观', address: '西安市华阴市华山镇', highlight: '五岳之西岳，长空栈道', ticket: '门票参考 ¥160（高铁约30分钟）', lat: 34.2739, lon: 108.9479 },
        ],
        foods: [
            { name: '回民街', category: '小吃街', address: '西安市莲湖区北院门', avgPrice: 50, signature: '肉夹馍、羊肉泡馍、甑糕、镜糕', lat: 34.2658, lon: 108.9402 },
            { name: '洒金桥美食街', category: '小吃街', address: '西安市莲湖区洒金桥', avgPrice: 40, signature: '胡辣汤、腊牛肉夹馍、油茶麻花', lat: 34.2664, lon: 108.9326 },
            { name: '西安饭庄', category: '陕菜', address: '西安市碑林区东大街', avgPrice: 90, signature: '葫芦鸡、菊花鱼、温拌腰丝', lat: 34.1987, lon: 108.8399 },
            { name: '老孙家牛羊肉泡馍', category: '陕西小吃', address: '西安市碑林区东大街', avgPrice: 50, signature: '羊肉泡馍、糖蒜', lat: null, lon: null },
        ],
    },
    '兰州': {
        spots: [
            { name: '甘肃省博物馆', type: '人文类', address: '兰州市七里河区西津西路3号', highlight: '铜奔马、丝绸之路文明', ticket: '免费', lat: 36.0666, lon: 103.7745 },
            { name: '中山桥', type: '历史类', address: '兰州市城关区滨河路', highlight: '黄河第一桥，铁桥夜景', ticket: '免费', lat: 36.0645, lon: 103.8170 },
            { name: '白塔山公园', type: '自然景观', address: '兰州市城关区北滨河中路', highlight: '俯瞰黄河与兰州城', ticket: '免费', lat: 36.0701, lon: 103.8122 },
            { name: '兰州水墨丹霞旅游景区', type: '自然景观', address: '兰州市永登县树屏镇', highlight: '丹霞地貌与丝路古道', ticket: '门票参考 ¥60', lat: null, lon: null },
            { name: '正宁路夜市', type: '人文类', address: '兰州市城关区正宁路', highlight: '兰州夜市街区', ticket: '免费', lat: 36.0513, lon: 103.8224 },
        ],
        foods: [
            { name: '马子禄牛肉面（大众巷店）', category: '兰州牛肉面', address: '兰州市城关区大众巷', avgPrice: 20, signature: '牛肉拉面、酱牛肉', lat: 36.0607, lon: 103.8218 },
            { name: '正宁路夜市', category: '小吃街', address: '兰州市城关区正宁路', avgPrice: 40, signature: '牛奶鸡蛋醪糟、烤羊肉、酿皮', lat: 36.0513, lon: 103.8224 },
            { name: '阿西娅羊羔肉', category: '西北菜', address: '兰州市城关区', avgPrice: 90, signature: '手抓羊肉、黄焖羊羔肉', lat: null, lon: null },
            { name: '杜记甜食', category: '兰州小吃', address: '兰州市城关区', avgPrice: 20, signature: '灰豆子、甜醅子、油炒粉', lat: null, lon: null },
        ],
    },
    '西宁': {
        spots: [
            { name: '塔尔寺', type: '历史类', address: '西宁市湟中区鲁沙尔镇', highlight: '藏传佛教格鲁派名寺，酥油花与壁画', ticket: '门票参考 ¥70', lat: 36.4875, lon: 101.5678 },
            { name: '青海省博物馆', type: '人文类', address: '西宁市城西区新宁广场', highlight: '青海历史与民族文化', ticket: '免费', lat: 36.6303, lon: 101.7559 },
            { name: '青海湖', type: '自然景观', address: '西宁市以西约150公里', highlight: '中国最大咸水湖，二郎剑景区', ticket: '门票参考 ¥90', lat: null, lon: null },
            { name: '东关清真大寺', type: '历史类', address: '西宁市城东区东关大街', highlight: '西北著名清真寺', ticket: '免费', lat: 36.6153, lon: 101.7974 },
            { name: '南山公园', type: '自然景观', address: '西宁市城中区南山', highlight: '城市观景公园，俯瞰西宁', ticket: '免费', lat: 36.6056, lon: 101.7730 },
        ],
        foods: [
            { name: '莫家街小吃街', category: '小吃街', address: '西宁市城中区莫家街', avgPrice: 40, signature: '酿皮、甜醅、手抓羊肉', lat: 36.6189, lon: 101.7860 },
            { name: '马忠食府', category: '青海小吃', address: '西宁市城中区莫家街', avgPrice: 50, signature: '酿皮、羊肠面、酸奶', lat: null, lon: null },
            { name: '益鑫羊肉手抓馆', category: '西北菜', address: '西宁市城东区', avgPrice: 90, signature: '手抓羊肉、牦牛酸奶', lat: null, lon: null },
            { name: '水井巷市场', category: '小吃市场', address: '西宁市城中区水井巷', avgPrice: 30, signature: '烤羊肉串、酸奶、焜锅馍', lat: 36.6195, lon: 101.7763 },
        ],
    },
    '银川': {
        spots: [
            { name: '西夏陵', type: '历史类', address: '银川市西夏区贺兰山东麓', highlight: '西夏王陵遗址，东方金字塔', ticket: '门票参考 ¥75', lat: 38.4426, lon: 106.0172 },
            { name: '宁夏博物馆', type: '人文类', address: '银川市金凤区人民广场东街6号', highlight: '西夏文物与回族文化', ticket: '免费', lat: 38.4849, lon: 106.2351 },
            { name: '镇北堡西部影城', type: '人文类', address: '银川市西夏区镇北堡镇', highlight: '经典影视取景地，明清城堡', ticket: '门票参考 ¥80', lat: null, lon: null },
            { name: '沙湖', type: '自然景观', address: '银川市平罗县沙湖', highlight: '沙漠、湖泊与芦苇湿地', ticket: '门票参考 ¥60', lat: 38.8257, lon: 106.3724 },
            { name: '贺兰山岩画', type: '历史类', address: '银川市贺兰县贺兰口', highlight: '古代游牧民族岩画', ticket: '门票参考 ¥60', lat: 38.7476, lon: 106.0188 },
        ],
        foods: [
            { name: '迎宾楼', category: '清真菜', address: '银川市兴庆区', avgPrice: 80, signature: '手抓羊肉、涮羊肉、羊杂碎', lat: null, lon: null },
            { name: '怀远夜市', category: '小吃街', address: '银川市西夏区文萃北街', avgPrice: 40, signature: '烤羊蹄、辣糊糊、牛肉饼', lat: null, lon: null },
            { name: '老毛手抓', category: '清真菜', address: '银川市兴庆区', avgPrice: 90, signature: '手抓羊肉、枸杞炖羊肉', lat: null, lon: null },
            { name: '鼓楼尚街', category: '小吃街', address: '银川市兴庆区', avgPrice: 40, signature: '羊杂碎、烩小吃、八宝茶', lat: null, lon: null },
        ],
    },
    '乌鲁木齐': {
        spots: [
            { name: '新疆维吾尔自治区博物馆', type: '人文类', address: '乌鲁木齐市沙依巴克区西北路581号', highlight: '楼兰文物与丝路展', ticket: '免费', lat: 43.8193, lon: 87.5835 },
            { name: '新疆国际大巴扎', type: '人文类', address: '乌鲁木齐市天山区解放南路510号', highlight: '集市与伊斯兰风格建筑', ticket: '免费', lat: 43.7800, lon: 87.6180 },
            { name: '天山天池', type: '自然景观', address: '乌鲁木齐市阜康市天山天池', highlight: '高山湖泊与博格达峰', ticket: '门票参考 ¥95（区间车另计）', lat: null, lon: null },
            { name: '红山公园', type: '自然景观', address: '乌鲁木齐市水磨沟区红山路', highlight: '城市地标公园，俯瞰市区', ticket: '免费', lat: null, lon: null },
            { name: '南山牧场', type: '自然景观', address: '乌鲁木齐县板房沟乡', highlight: '天山草原与雪岭云杉', ticket: '门票参考 ¥45', lat: 43.8799, lon: 86.4827 },
        ],
        foods: [
            { name: '五一星光夜市', category: '小吃街', address: '乌鲁木齐市沙依巴克区', avgPrice: 50, signature: '烤羊肉串、烤包子、酸奶', lat: null, lon: null },
            { name: '血站大盘鸡', category: '新疆菜', address: '乌鲁木齐市沙依巴克区', avgPrice: 70, signature: '大盘鸡、皮带面', lat: 43.8238, lon: 87.6271 },
            { name: '米拉吉', category: '新疆菜', address: '乌鲁木齐市天山区', avgPrice: 100, signature: '抓饭、烤羊排、酸奶', lat: null, lon: null },
            { name: '阿布拉的馕', category: '新疆小吃', address: '乌鲁木齐市天山区', avgPrice: 15, signature: '馕、烤包子', lat: null, lon: null },
        ],
    },
    '香港': {
        spots: [
            { name: '维多利亚港', type: '自然景观', address: '香港岛与九龙之间', highlight: '维港夜景与天星小轮', ticket: '免费', lat: 22.2930, lon: 114.1690 },
            { name: '香港故宫文化博物馆', type: '人文类', address: '香港九龙西九文化区博物馆道8号', highlight: '故宫文物展与紫禁城建筑', ticket: '门票参考 HK$60', lat: 22.3010, lon: 114.1520 },
            { name: '太平山顶', type: '自然景观', address: '香港岛山顶道', highlight: '山顶缆车与维港全景', ticket: '免费（缆车另计）', lat: 22.2760, lon: 114.1430 },
            { name: '黄大仙祠', type: '历史类', address: '香港九龙黄大仙竹园村2号', highlight: '香港著名庙宇', ticket: '免费', lat: 22.3430, lon: 114.1940 },
            { name: '香港迪士尼乐园', type: '其他', address: '香港新界大屿山竹篙湾', highlight: '主题乐园', ticket: '门票参考 HK$639 起', lat: 22.3130, lon: 114.0410 },
        ],
        foods: [
            { name: '添好运（深水埗店）', category: '港式点心', address: '香港九龙深水埗福荣街9-11号', avgPrice: 60, signature: '酥皮焗叉烧包、虾饺、烧卖', lat: null, lon: null },
            { name: '兰芳园（中环店）', category: '港式茶餐厅', address: '香港中环结志街2号', avgPrice: 50, signature: '丝袜奶茶、菠萝油、猪扒包', lat: 22.2876, lon: 114.1525 },
            { name: '九记牛腩', category: '港式面食', address: '香港中环歌赋街21号', avgPrice: 80, signature: '清汤牛腩、咖喱牛筋腩', lat: null, lon: null },
            { name: '庙街夜市', category: '小吃街', address: '香港九龙油麻地庙街', avgPrice: 60, signature: '煲仔饭、避风塘炒蟹、肠粉', lat: 22.3068, lon: 114.1694 },
        ],
    },
    '澳门': {
        spots: [
            { name: '大三巴牌坊', type: '历史类', address: '澳门大三巴街', highlight: '圣保禄教堂遗址，澳门地标', ticket: '免费', lat: 22.1975, lon: 113.5408 },
            { name: '妈阁庙', type: '历史类', address: '澳门妈阁庙前地', highlight: '澳门最古老庙宇', ticket: '免费', lat: 22.1860, lon: 113.5310 },
            { name: '澳门旅游塔', type: '其他', address: '澳门南湾新填海区', highlight: '观光塔与空中漫步', ticket: '门票参考 MOP$165', lat: 22.1800, lon: 113.5365 },
            { name: '路环岛', type: '自然景观', address: '澳门路环', highlight: '海滨渔村与黑沙海滩', ticket: '免费', lat: 22.1180, lon: 113.5600 },
            { name: '澳门威尼斯人', type: '其他', address: '澳门路氹城', highlight: '水城主题度假城', ticket: '免费入场', lat: 22.1480, lon: 113.5630 },
        ],
        foods: [
            { name: '安德鲁饼店（路环总店）', category: '澳门小吃', address: '澳门路环市区挞沙街1号', avgPrice: 20, signature: '葡式蛋挞', lat: null, lon: null },
            { name: '玛嘉烈蛋挞', category: '澳门小吃', address: '澳门半岛马统领街', avgPrice: 20, signature: '葡式蛋挞', lat: null, lon: null },
            { name: '黄枝记粥面店', category: '粤式面食', address: '澳门半岛议事亭前地', avgPrice: 80, signature: '云吞面、虾子捞面', lat: null, lon: null },
            { name: '官也街', category: '小吃街', address: '澳门氹仔官也街', avgPrice: 50, signature: '猪扒包、木糠布丁、手信', lat: 22.1535, lon: 113.5570 },
        ],
    },
    '台北': {
        spots: [
            { name: '台北故宫博物院', type: '人文类', address: '台北市士林区至善路二段221号', highlight: '中华文物典藏，翠玉白菜', ticket: '门票参考 NT$350', lat: 25.1020, lon: 121.5485 },
            { name: '中正纪念堂', type: '历史类', address: '台北市中正区中山南路21号', highlight: '纪念堂与自由广场', ticket: '免费', lat: 25.0350, lon: 121.5180 },
            { name: '西门红楼', type: '历史类', address: '台北市万华区成都路10号', highlight: '百年红楼剧场与文创市集', ticket: '免费', lat: 25.0420, lon: 121.5070 },
            { name: '象山亲山步道', type: '自然景观', address: '台北市信义区', highlight: '拍摄台北101夜景', ticket: '免费', lat: 25.0270, lon: 121.5750 },
            { name: '北投温泉', type: '自然景观', address: '台北市北投区', highlight: '温泉街区与地热谷', ticket: '免费（汤屋另计）', lat: 25.1370, lon: 121.5020 },
        ],
        foods: [
            { name: '鼎泰丰（信义总店）', category: '小笼包', address: '台北市大安区信义路二段194号', avgPrice: 120, signature: '小笼包、红油抄手', lat: null, lon: null },
            { name: '林东芳牛肉面', category: '台湾牛肉面', address: '台北市中山区八德路二段274号', avgPrice: 60, signature: '半筋半肉面', lat: null, lon: null },
            { name: '士林夜市', category: '小吃街', address: '台北市士林区基河路', avgPrice: 50, signature: '蚵仔煎、大鸡排、珍珠奶茶', lat: 25.0935, lon: 121.5261 },
            { name: '永康街', category: '美食街', address: '台北市大安区永康街', avgPrice: 80, signature: '牛肉面、芒果冰、小笼包', lat: 25.0325, lon: 121.5297 },
        ],
    },
    '高雄': {
        spots: [
            { name: '驳二艺术特区', type: '人文类', address: '高雄市盐埕区大勇路1号', highlight: '港口仓库艺术园区', ticket: '免费', lat: 22.6200, lon: 120.2800 },
            { name: '莲池潭', type: '自然景观', address: '高雄市左营区莲池潭', highlight: '龙虎塔与春秋阁', ticket: '免费', lat: 22.6800, lon: 120.2960 },
            { name: '西子湾', type: '自然景观', address: '高雄市鼓山区西子湾', highlight: '海景与夕阳', ticket: '免费', lat: 22.6240, lon: 120.2650 },
            { name: '打狗英国领事馆', type: '历史类', address: '高雄市鼓山区莲海路20号', highlight: '近代领事馆旧址', ticket: '门票参考 NT$99', lat: 22.6210, lon: 120.2660 },
            { name: '佛光山佛陀纪念馆', type: '人文类', address: '高雄市大树区', highlight: '佛教文化园区', ticket: '免费', lat: 22.7550, lon: 120.4450 },
        ],
        foods: [
            { name: '六合夜市', category: '小吃街', address: '高雄市新兴区六合二路', avgPrice: 50, signature: '木瓜牛奶、棺材板、海产粥', lat: 22.6324, lon: 120.3001 },
            { name: '瑞丰夜市', category: '小吃街', address: '高雄市左营区裕诚路', avgPrice: 50, signature: '蚵仔煎、咸酥鸡', lat: null, lon: null },
            { name: '老江红茶牛奶', category: '高雄小吃', address: '高雄市新兴区', avgPrice: 25, signature: '红茶牛奶', lat: null, lon: null },
            { name: '兴隆居', category: '高雄小吃', address: '高雄市前金区', avgPrice: 25, signature: '汤包、酥饼', lat: null, lon: null },
        ],
    },
    '台中': {
        spots: [
            { name: '彩虹眷村', type: '人文类', address: '台中市南屯区春安路56巷', highlight: '彩绘村落', ticket: '免费', lat: 24.1330, lon: 120.6100 },
            { name: '高美湿地', type: '自然景观', address: '台中市清水区高美湿地', highlight: '湿地夕阳与风车', ticket: '免费', lat: 24.3030, lon: 120.5460 },
            { name: '台中国家歌剧院', type: '人文类', address: '台中市西屯区惠来路二段101号', highlight: '曲线建筑与艺术演出', ticket: '免费', lat: 24.1630, lon: 120.6400 },
            { name: '台中公园', type: '自然景观', address: '台中市中区台中公园', highlight: '城市公园与湖心亭', ticket: '免费', lat: 24.1440, lon: 120.6830 },
            { name: '雾峰林家宅园', type: '历史类', address: '台中市雾峰区', highlight: '近代宅园建筑', ticket: '门票参考 NT$100', lat: 24.0630, lon: 120.7000 },
        ],
        foods: [
            { name: '宫原眼科', category: '甜品', address: '台中市中区中山路20号', avgPrice: 60, signature: '冰淇淋、凤梨酥', lat: null, lon: null },
            { name: '逢甲夜市', category: '小吃街', address: '台中市西屯区文华路', avgPrice: 50, signature: '大肠包小肠、鸡排、明伦蛋饼', lat: 24.1779, lon: 120.6457 },
            { name: '春水堂（四维店）', category: '茶饮', address: '台中市西区四维街', avgPrice: 40, signature: '珍珠奶茶、茶点', lat: 24.1879, lon: 120.5938 },
            { name: '第二市场', category: '小吃市场', address: '台中市中区', avgPrice: 40, signature: '卤肉饭、麻芛、老赖红茶', lat: null, lon: null },
        ],
    },
    '花莲': {
        spots: [
            { name: '太鲁阁国家公园', type: '自然景观', address: '花莲县秀林乡', highlight: '大理石峡谷与燕子口', ticket: '免费', lat: 24.1580, lon: 121.6200 },
            { name: '七星潭', type: '自然景观', address: '花莲县新城乡', highlight: '海湾砾石滩', ticket: '免费', lat: 24.0300, lon: 121.6280 },
            { name: '清水断崖', type: '自然景观', address: '花莲县秀林乡苏花公路', highlight: '太平洋断崖', ticket: '免费', lat: 24.2200, lon: 121.6500 },
            { name: '花莲铁道文化园区', type: '人文类', address: '花莲县花莲市中山路71号', highlight: '旧铁道遗址', ticket: '免费', lat: 23.9770, lon: 121.6090 },
            { name: '松园别馆', type: '历史类', address: '花莲县花莲市松园街65号', highlight: '日式军事建筑', ticket: '门票参考 NT$50', lat: 23.9830, lon: 121.6150 },
        ],
        foods: [
            { name: '东大门夜市', category: '小吃街', address: '花莲县花莲市', avgPrice: 50, signature: '炸弹葱油饼、烤玉米', lat: null, lon: null },
            { name: '公正包子', category: '花莲小吃', address: '花莲县花莲市仁爱街', avgPrice: 25, signature: '小笼包、蒸饺', lat: 23.9735, lon: 121.6060 },
            { name: '液香扁食', category: '花莲小吃', address: '花莲县花莲市信义街', avgPrice: 30, signature: '扁食', lat: 23.9747, lon: 121.6041 },
            { name: '曾记麻糬', category: '花莲小吃', address: '花莲县花莲市', avgPrice: 20, signature: '麻糬', lat: null, lon: null },
        ],
    },
    '厦门': {
        spots: [
            { name: '鼓浪屿', type: '自然景观', address: '厦门市思明区鼓浪屿', highlight: '世界文化遗产岛屿，万国建筑与钢琴之岛', ticket: '免费（船票参考 ¥35）', lat: 24.4446, lon: 118.0674 },
            { name: '南普陀寺', type: '历史类', address: '厦门市思明区思明南路515号', highlight: '闽南名刹，五老峰下', ticket: '免费', lat: 24.4410, lon: 118.0966 },
            { name: '厦门大学', type: '人文类', address: '厦门市思明区思明南路422号', highlight: '嘉庚建筑校园，芙蓉湖', ticket: '免费（需预约）', lat: 24.4373, lon: 118.0982 },
            { name: '胡里山炮台', type: '历史类', address: '厦门市思明区曾厝垵路2号', highlight: '清代海防炮台与克虏伯大炮', ticket: '门票参考 ¥25', lat: 24.4289, lon: 118.1066 },
            { name: '曾厝垵', type: '人文类', address: '厦门市思明区曾厝垵', highlight: '文艺渔村街区', ticket: '免费', lat: null, lon: null },
            { name: '环岛路', type: '自然景观', address: '厦门市思明区环岛路', highlight: '滨海骑行道与沙滩', ticket: '免费', lat: 24.5566, lon: 118.3897 },
        ],
        foods: [
            { name: '月华沙茶面（镇邦路店）', category: '闽南小吃', address: '厦门市思明区镇邦路78号', avgPrice: 25, signature: '沙茶面、花生汤', lat: null, lon: null },
            { name: '1980烧肉粽（中山路店）', category: '闽南小吃', address: '厦门市思明区中山路商圈', avgPrice: 30, signature: '烧肉粽、沙茶肉串、扁食汤', lat: null, lon: null },
            { name: '临家闽南菜（环岛路店）', category: '闽南菜', address: '厦门市思明区环岛南路', avgPrice: 110, signature: '姜母鸭、海蛎煎、土笋冻', lat: 24.4720, lon: 118.1180 },
            { name: '好德来姜母鸭（中山路店）', category: '闽南菜', address: '厦门市思明区中山路商圈', avgPrice: 60, signature: '砂锅姜母鸭、面线糊', lat: null, lon: null },
            { name: '八市（第八市场）', category: '海鲜市场', address: '厦门市思明区开禾路', avgPrice: 60, signature: '海鲜加工、五香卷、土笋冻', lat: null, lon: null },
        ],
    },
    '苏州': {
        spots: [
            { name: '拙政园', type: '历史类', address: '苏州市姑苏区东北街178号', highlight: '中国四大名园，江南园林', ticket: '门票参考 ¥80', lat: 31.3243, lon: 120.6289 },
            { name: '苏州博物馆', type: '人文类', address: '苏州市姑苏区东北街204号', highlight: '贝聿铭设计，吴门书画与文物', ticket: '免费预约', lat: 31.3233, lon: 120.6277 },
            { name: '平江路', type: '人文类', address: '苏州市姑苏区平江路', highlight: '历史街区与小桥流水', ticket: '免费', lat: 31.3128, lon: 120.6339 },
            { name: '虎丘', type: '历史类', address: '苏州市姑苏区虎丘山门内8号', highlight: '吴中第一名胜，云岩寺塔', ticket: '门票参考 ¥70', lat: 31.3300, lon: 120.5794 },
            { name: '金鸡湖', type: '自然景观', address: '苏州市工业园区金鸡湖', highlight: '城市湖泊与东方之门', ticket: '免费', lat: 31.3116, lon: 120.6998 },
        ],
        foods: [
            { name: '松鹤楼（观前街店）', category: '苏帮菜', address: '苏州市姑苏区太监弄72号', avgPrice: 140, signature: '松鼠鳜鱼、响油鳝糊、清炒虾仁', lat: 31.3106, lon: 120.6257 },
            { name: '得月楼（观前店）', category: '苏帮菜', address: '苏州市姑苏区太监弄43号', avgPrice: 130, signature: '松鼠鳜鱼、莼菜银鱼羹', lat: 31.2268, lon: 121.4922 },
            { name: '哑巴生煎（临顿路店）', category: '苏式小吃', address: '苏州市姑苏区临顿路温家岸12号', avgPrice: 25, signature: '哑巴生煎、牛肉粉丝汤', lat: 31.3151, lon: 120.6285 },
            { name: '山塘街', category: '小吃街', address: '苏州市姑苏区山塘街', avgPrice: 50, signature: '苏式汤面、海棠糕、梅花糕', lat: 31.3229, lon: 120.5952 },
        ],
    },
    '青岛': {
        spots: [
            { name: '栈桥', type: '历史类', address: '青岛市市南区太平路12号', highlight: '青岛地标，回澜阁与海鸥', ticket: '免费', lat: 36.0601, lon: 120.3199 },
            { name: '八大关', type: '历史类', address: '青岛市市南区八大关', highlight: '万国建筑区，花石楼', ticket: '免费', lat: 36.0540, lon: 120.3507 },
            { name: '青岛啤酒博物馆', type: '人文类', address: '青岛市市北区登州路56号', highlight: '百年啤酒厂与生产线', ticket: '门票参考 ¥60', lat: 36.0792, lon: 120.3471 },
            { name: '崂山', type: '自然景观', address: '青岛市崂山区崂山', highlight: '海上名山，太清宫', ticket: '门票参考 ¥90', lat: 36.1359, lon: 120.6638 },
            { name: '五四广场', type: '人文类', address: '青岛市市南区东海西路', highlight: '五月的风与浮山湾夜景', ticket: '免费', lat: 36.0644, lon: 120.3840 },
            { name: '青岛海昌极地海洋公园', type: '其他', address: '青岛市崂山区东海东路60号', highlight: '海洋动物主题公园', ticket: '门票参考 ¥240', lat: null, lon: null },
        ],
        foods: [
            { name: '青岛啤酒街', category: '美食街', address: '青岛市市北区登州路', avgPrice: 100, signature: '原浆啤酒、辣炒蛤蜊、烧烤', lat: null, lon: null },
            { name: '春和楼', category: '鲁菜', address: '青岛市市南区中山路', avgPrice: 90, signature: '香酥鸡、油爆海螺', lat: 36.0709, lon: 120.3184 },
            { name: '船歌鱼水饺', category: '青岛小吃', address: '青岛市市南区', avgPrice: 80, signature: '鲅鱼水饺、墨鱼水饺', lat: 36.0668, lon: 120.3780 },
            { name: '劈柴院', category: '小吃街', address: '青岛市市南区中山路', avgPrice: 50, signature: '海鲜、锅贴、豆腐脑', lat: 36.0712, lon: 120.3181 },
        ],
    },
    '三亚': {
        spots: [
            { name: '亚龙湾', type: '自然景观', address: '三亚市吉阳区亚龙湾', highlight: '热带海滨，沙滩与珊瑚', ticket: '免费', lat: 18.2100, lon: 109.6400 },
            { name: '天涯海角', type: '自然景观', address: '三亚市天涯区天涯海角', highlight: '海滨礁石与石刻', ticket: '门票参考 ¥81', lat: 18.2940, lon: 109.3490 },
            { name: '南山文化旅游区', type: '人文类', address: '三亚市崖州区南山', highlight: '海上观音与南山寺', ticket: '门票参考 ¥129', lat: 18.3000, lon: 109.1900 },
            { name: '蜈支洲岛', type: '自然景观', address: '三亚市海棠区蜈支洲岛', highlight: '海岛潜水与水上项目', ticket: '门票参考 ¥144（含船票）', lat: 18.3130, lon: 109.7620 },
            { name: '三亚亚特兰蒂斯水世界', type: '其他', address: '三亚市海棠区海棠北路', highlight: '水上乐园', ticket: '门票参考 ¥300', lat: 18.4020, lon: 109.7480 },
        ],
        foods: [
            { name: '第一市场', category: '海鲜市场', address: '三亚市天涯区新建街', avgPrice: 100, signature: '海鲜加工、和乐蟹、芒果', lat: null, lon: null },
            { name: '嗲嗲的椰子鸡', category: '海南菜', address: '三亚市吉阳区', avgPrice: 100, signature: '椰子鸡火锅、竹荪', lat: null, lon: null },
            { name: '林姐香味海鲜', category: '海鲜', address: '三亚市天涯区', avgPrice: 120, signature: '和乐蟹、基围虾、清蒸石斑', lat: null, lon: null },
            { name: '群众街小吃', category: '小吃街', address: '三亚市天涯区群众街', avgPrice: 40, signature: '海南粉、清补凉、椰子饭', lat: null, lon: null },
        ],
    },
    '桂林': {
        spots: [
            { name: '漓江', type: '自然景观', address: '桂林市阳朔县漓江', highlight: '山水甲天下，兴坪佳境', ticket: '游船参考 ¥210', lat: 25.0700, lon: 110.4394 },
            { name: '象鼻山', type: '自然景观', address: '桂林市象山区滨江路', highlight: '桂林城徽，水月洞', ticket: '门票参考 ¥55', lat: 25.2672, lon: 110.2961 },
            { name: '靖江王城', type: '历史类', address: '桂林市秀峰区王城路1号', highlight: '明代藩王府与独秀峰', ticket: '门票参考 ¥100', lat: 25.2817, lon: 110.2991 },
            { name: '阳朔西街', type: '人文类', address: '桂林市阳朔县西街', highlight: '中西文化交融老街', ticket: '免费', lat: null, lon: null },
            { name: '龙脊梯田', type: '自然景观', address: '桂林市龙胜各族自治县龙脊镇', highlight: '梯田景观与壮寨', ticket: '门票参考 ¥80', lat: null, lon: null },
        ],
        foods: [
            { name: '桂林米粉（石记）', category: '桂林小吃', address: '桂林市秀峰区', avgPrice: 20, signature: '卤菜粉、锅烧', lat: null, lon: null },
            { name: '椿记烧鹅', category: '桂菜', address: '桂林市秀峰区', avgPrice: 80, signature: '烧鹅、漓江啤酒鱼', lat: 25.2688, lon: 110.2896 },
            { name: '阳朔啤酒鱼', category: '桂菜', address: '桂林市阳朔县', avgPrice: 90, signature: '啤酒鱼、田螺酿', lat: null, lon: null },
            { name: '正阳步行街', category: '小吃街', address: '桂林市秀峰区正阳路', avgPrice: 40, signature: '米粉、桂花糕、油茶', lat: 25.2767, lon: 110.2983 },
        ],
    },
    '丽江': {
        spots: [
            { name: '丽江古城', type: '历史类', address: '丽江市古城区丽江古城', highlight: '世界文化遗产古城，四方街与水系', ticket: '免费（古城维护费另计）', lat: 26.8720, lon: 100.2340 },
            { name: '玉龙雪山', type: '自然景观', address: '丽江市玉龙纳西族自治县', highlight: '冰川雪山与蓝月谷', ticket: '门票参考 ¥100（大索道另计）', lat: 27.1000, lon: 100.1800 },
            { name: '束河古镇', type: '历史类', address: '丽江市古城区束河街道', highlight: '茶马古道古镇', ticket: '免费', lat: 26.9130, lon: 100.2100 },
            { name: '黑龙潭公园', type: '自然景观', address: '丽江市古城区民主路', highlight: '雪山倒影与得月楼', ticket: '参考 ¥50（古城维护费）', lat: 26.8900, lon: 100.2320 },
            { name: '泸沽湖', type: '自然景观', address: '丽江市宁蒗彝族自治县泸沽湖', highlight: '高原湖泊与摩梭村落（车程较远）', ticket: '门票参考 ¥70', lat: 27.7000, lon: 100.7900 },
        ],
        foods: [
            { name: '阿妈意纳西饮食院', category: '纳西菜', address: '丽江市古城区五一街', avgPrice: 70, signature: '纳西烤鱼、水性杨花', lat: null, lon: null },
            { name: '丽江古城四方街小吃', category: '小吃街', address: '丽江市古城区四方街', avgPrice: 40, signature: '鸡豆凉粉、丽江粑粑', lat: null, lon: null },
            { name: '忠义市场', category: '小吃市场', address: '丽江市古城区忠义市场', avgPrice: 30, signature: '烤饵块、米灌肠', lat: null, lon: null },
            { name: '滇西王子', category: '云南菜', address: '丽江市古城区', avgPrice: 90, signature: '野生菌火锅、腊排骨', lat: null, lon: null },
        ],
    },
    '洛阳': {
        spots: [
            { name: '龙门石窟', type: '历史类', address: '洛阳市洛龙区龙门镇', highlight: '世界文化遗产，卢舍那大佛', ticket: '门票参考 ¥90', lat: 34.5560, lon: 112.4770 },
            { name: '白马寺', type: '历史类', address: '洛阳市洛龙区白马寺镇', highlight: '中国第一古刹', ticket: '门票参考 ¥35', lat: 34.7164, lon: 112.5946 },
            { name: '洛阳博物馆', type: '人文类', address: '洛阳市洛龙区聂泰路', highlight: '河洛文明与唐三彩', ticket: '免费', lat: 34.6433, lon: 112.4520 },
            { name: '老君山', type: '自然景观', address: '洛阳市栾川县老君山', highlight: '云海金顶与十里画屏', ticket: '门票参考 ¥100', lat: 33.7186, lon: 111.6494 },
            { name: '洛邑古城', type: '人文类', address: '洛阳市老城区九都东路', highlight: '汉服夜游街区', ticket: '免费', lat: 34.6810, lon: 112.4847 },
        ],
        foods: [
            { name: '真不同（洛阳水席）', category: '豫菜', address: '洛阳市老城区中州东路', avgPrice: 90, signature: '牡丹燕菜、连汤肉片', lat: null, lon: null },
            { name: '老城十字街夜市', category: '小吃街', address: '洛阳市老城区十字街', avgPrice: 40, signature: '不翻汤、浆面条、锅贴', lat: null, lon: null },
            { name: '马杰山牛肉汤', category: '洛阳小吃', address: '洛阳市瀍河回族区', avgPrice: 25, signature: '牛肉汤、饼丝', lat: 34.6957, lon: 112.5070 },
            { name: '民主街小吃', category: '小吃街', address: '洛阳市老城区民主街', avgPrice: 30, signature: '烫面角、丸子汤', lat: 34.6857, lon: 112.4847 },
        ],
    },
    '敦煌': {
        spots: [
            { name: '莫高窟', type: '历史类', address: '敦煌市东南25公里', highlight: '世界文化遗产，壁画与彩塑', ticket: '门票参考 ¥238（需预约）', lat: 40.0380, lon: 94.8053 },
            { name: '鸣沙山月牙泉', type: '自然景观', address: '敦煌市南5公里', highlight: '沙漠清泉与驼队', ticket: '门票参考 ¥110', lat: 40.0874, lon: 94.6756 },
            { name: '敦煌博物馆', type: '人文类', address: '敦煌市沙州镇', highlight: '敦煌历史文物与丝路展', ticket: '免费', lat: 40.1292, lon: 94.6616 },
            { name: '雅丹国家地质公园', type: '自然景观', address: '敦煌市西北约180公里', highlight: '雅丹地貌与魔鬼城', ticket: '门票参考 ¥120', lat: null, lon: null },
            { name: '沙州夜市', type: '人文类', address: '敦煌市沙州镇', highlight: '夜市街区与手工艺品', ticket: '免费', lat: 40.2323, lon: 94.6968 },
        ],
        foods: [
            { name: '沙州夜市小吃街', category: '小吃街', address: '敦煌市沙州镇沙州夜市', avgPrice: 50, signature: '驴肉黄面、杏皮水、烤羊肉', lat: 40.2323, lon: 94.6968 },
            { name: '达记驴肉黄面', category: '敦煌小吃', address: '敦煌市沙州镇', avgPrice: 40, signature: '驴肉黄面', lat: null, lon: null },
            { name: '靖远羊羔肉', category: '西北菜', address: '敦煌市沙州镇', avgPrice: 80, signature: '羊羔肉、胡羊焖饼', lat: null, lon: null },
            { name: '顺张黄面馆', category: '敦煌小吃', address: '敦煌市沙州镇', avgPrice: 40, signature: '黄面、驴肉', lat: null, lon: null },
        ],
    },
};

/**
 * 城市名归一：支持全称（杭州市 / 香港特别行政区）与简称，未收录返回 null。
 * @returns {{city: string, spots: Array, foods: Array}|null}
 */
function getCity(city) {
    var raw = String(city || '').trim();
    if (!raw) return null;
    var keys = [raw];
    var short = raw.replace(/(特别行政区|自治州|地区|盟|市|省)$/, '');
    if (short && keys.indexOf(short) < 0) keys.push(short);
    for (var i = 0; i < keys.length; i += 1) {
        var k = keys[i];
        if (PLACES[k]) return { city: k, spots: PLACES[k].spots, foods: PLACES[k].foods };
    }
    return null;
}

/** 是否收录该城市 */
function hasCity(city) { return !!getCity(city); }

/** 已收录城市列表 */
function listCities() { return Object.keys(PLACES); }

module.exports = {
    SPOT_TYPES: SPOT_TYPES,
    PLACES: PLACES,
    getCity: getCity,
    hasCity: hasCity,
    listCities: listCities,
};
