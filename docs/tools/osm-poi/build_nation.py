# -*- coding: utf-8 -*-
"""把 OSM 抓取的全国 POI 原始数据整理成小程序离线场所库 utils/poi-nation.js"""
import json, re, math, os, sys, io, collections

BASE = os.path.dirname(os.path.abspath(__file__))
CITIES = json.load(open(os.path.join(BASE, 'cities.json'), encoding='utf-8'))
SPOT_TYPES = ['历史类', '人文类', '自然景观', '其他']

CJK = re.compile(r'[\u4e00-\u9fff]')
def cjk_count(s): return len(CJK.findall(s or ''))

# ---------------- 名称清洗 ----------------
FOOD_GENERIC = re.compile(r'^(.*食堂$|.*员工餐$|餐厅|饭店|餐馆|美食|小吃|快餐|咖啡|咖啡厅|咖啡馆|咖啡店|饮品|饮品店|奶茶|汉堡|披萨|火锅|烧烤|食堂|中餐厅|西餐厅|自助餐|酒楼|大排档|早餐|早餐店|面馆|面店|粉店|茶餐厅|商店|超市|便利店|食堂|美食城|美食广场|大排档|夜宵|快餐店|小吃店|熟食|蛋糕店|面包店|甜品店|酒吧|餐吧|食堂|员工食堂|清真餐厅|蔬菜|水果|茶馆|茶楼|茶室|奶茶店|冷饮店|冰淇淋店|酸奶店|小吃部|餐饮|饭店餐厅|中餐|西餐|快餐厅|饮食店|小馆|私房菜|家常菜馆|大食堂|游客餐厅|服务区餐厅|美食街|小吃街|restaurant|cafe|shop)$', re.I)
SPOT_GENERIC = re.compile(r'^(学生食堂|员工食堂|职工食堂|食堂|观景点|观景台|景点|景区|公园|花园|广场|亭|塔|寺庙|教堂|博物馆|停车场|入口|出口|游客中心|旅游厕所|卫生间|厕所|亭子|小亭|凉亭|长廊|走廊|桥|大门|山门|牌坊|石碑|纪念碑|石狮|雕像|雕塑|壁画|荷花池|水池|假山|草坪|树林|花坛|茶室|亭台|楼阁|公厕|洗手间|售票处|检票口|管理处|办公室|码头|渡口|车站|停车区|休息区|平台|观景平台|取景地|拍照点|打卡点|景点入口|景区入口|停车场入口|游客服务中心|游客中心服务点|入口广场|集散中心|服务中心|游客集散中心|景区大门|大门|广场|喷泉|花海|观景亭|休息亭|长廊|碑亭|蘑菇亭|六角亭|四角亭|凉亭|小广场|健身区|儿童游乐区|游乐区|亲水平台|栈道|木栈道|步道|游步道|登山步道|健康步道|解说牌|导览牌|指示牌|宣传栏|公告栏|垃圾桶|配电房|泵房|公厕|旅游公厕|星级公厕|AAA卫生间|停车场|生态停车场|大巴停车场|小车停车场|观光车|售票厅|检票处|安检处|医务室|母婴室|警务室|监控室|广播室|机房|仓库|食堂|商店|小卖部|售卖亭|售货亭|茶座|茶庄|咖啡厅|餐厅|饭店|民宿|农家乐|酒店|宾馆|客栈|度假村管理处|管委会|管理处|办公室|会议室|宿舍|厕所|卫生间|洗手间|公厕|WC|P)$', re.I)
BAD_NAME = re.compile(r'^[A-Za-z0-9\s\-_#.,，、()（）/\\+*&:：?？!！]+$')

def pick_zh(tags, keys):
    best, best_score = '', -1
    for k in keys:
        v = (tags.get(k) or '').strip()
        if not v: continue
        toks = re.split(r'\s+', v)
        # 选含汉字最多的词段（处理 “藏文 河支寺”“The Peak 山頂” 这类双语名）
        tok = max(toks, key=lambda x: cjk_count(x))
        if cjk_count(tok) < 2: continue
        # 去掉词段开头的非汉字字符（保留中文括号及其内容，如「田村·酸汤牦牛肉（大昭寺店）」）
        m = re.search(r'[\u4e00-\u9fff]', tok)
        if not m: continue
        tok = tok[m.start():].strip()
        tok = re.sub(r'[（(]\s*$', '', tok).strip('·- ')
        if cjk_count(tok) < 2: continue
        score = cjk_count(tok) * 10 - len(tok)
        if score > best_score:
            best_score, best = score, tok
    best = re.sub(r'\s+', '', best) if cjk_count(best) > 0 and len(best) <= 6 and ' ' in best and not re.search(r'[A-Za-z]', best) else best
    return best.strip()

def _addr_cjk(v):
    """地址片段清洗：只保留含汉字的片段，并去掉混排的拉丁文（如 德輔道西DesVoeuxRoadWest -> 德輔道西）"""
    v = re.sub(r'\s+', ' ', (v or '').strip())
    if not re.search(r'[\u4e00-\u9fff]', v): return ''
    v = re.sub(r'[A-Za-z][A-Za-z0-9.\'\- ]*', '', v).strip(' ,.')
    return v

def clean_addr(tags):
    full = _addr_cjk(tags.get('addr:full'))
    if full: return full[:44]
    segs = []
    for k in ('addr:province', 'addr:state', 'addr:city', 'addr:county', 'addr:district', 'addr:suburb', 'addr:place', 'addr:street', 'addr:housenumber'):
        v = _addr_cjk(tags.get(k))
        if not v or len(v) > 24: continue
        if segs and (v in segs or segs[-1] == v): continue
        segs.append(v)
    s = re.sub(r'\s+', '', ''.join(segs))
    if not re.search(r'[\u4e00-\u9fff]', s): return ''
    return s[:44]

CUISINE_MAP = {
    'chinese': '中餐', 'sichuan': '川菜', 'sichuanese': '川菜', 'hunan': '湘菜', 'hunanese': '湘菜', 'cantonese': '粤菜',
    'guangdong': '粤菜', 'hot_pot': '火锅', 'hotpot': '火锅', 'noodles': '面食', 'noodle': '面食', 'noodle_bar': '面馆',
    'dumpling': '饺子', 'dumplings': '饺子', 'baozi': '包子', 'bbq': '烧烤', 'barbecue': '烧烤', 'seafood': '海鲜', 'fish': '鱼鲜',
    'japanese': '日料', 'sushi': '寿司', 'ramen': '拉面', 'korean': '韩餐', 'western': '西餐', 'italian': '意餐', 'burger': '汉堡',
    'pizza': '披萨', 'sandwich': '三明治', 'coffee_shop': '咖啡', 'coffee': '咖啡', 'tea': '茶饮', 'bubble_tea': '奶茶',
    'tea_house': '茶馆', 'dessert': '甜品', 'ice_cream': '冰淇淋', 'bakery': '烘焙', 'breakfast': '早餐', 'vegetarian': '素食',
    'vegan': '素食', 'buffet': '自助餐', 'asian': '亚洲菜', 'thai': '泰餐', 'vietnamese': '越南菜', 'indian': '印度菜',
    'turkish': '土耳其菜', 'middle_eastern': '中东菜', 'fried_chicken': '炸鸡', 'chicken': '鸡肉', 'fast_food': '快餐',
    'regional': '地方菜', 'local': '地方菜', 'taiwanese': '台湾菜', 'hakka': '客家菜', 'beijing': '京菜', 'shanghai': '本帮菜',
    'hubei': '鄂菜', 'shaanxi': '陕菜', 'yunnan': '云南菜', 'guizhou': '贵州菜', 'xinjiang': '新疆菜', 'tibetan': '藏餐',
    'mongolian': '蒙餐', 'northeastern': '东北菜', 'fujian': '闽菜', 'zhejiang': '浙菜', 'jiangsu': '苏菜', 'anhui': '徽菜',
    'shandong': '鲁菜', 'henan': '豫菜', 'jiangxi': '赣菜', 'gansu': '陇菜', 'qinghai': '青海菜', 'guangxi': '桂菜',
    'hainan': '海南菜', 'macanese': '澳门菜', 'portuguese': '葡国菜', 'hong_kong': '港式', 'dim_sum': '点心', 'congee': '粥粉面',
    'steak': '牛排', 'grill': '烧烤', 'grilled': '烧烤', 'fried': '炸物', 'snack': '小吃', 'street_food': '街头小吃',
    'bistro': '小馆', 'pub': '酒吧', 'bar': '酒吧', 'juice': '果汁', 'smoothie': '果昔', 'desserts': '甜品', 'cafe': '咖啡',
}
FOOD_BASE = ['中餐厅', '快餐小吃', '美食广场', '咖啡饮品']
CHAIN_RE = re.compile(r'肯德基|KFC|麦当劳|McDonald|星巴克|Starbucks|德克士|汉堡王|华莱士|蜜雪冰城|瑞幸|luckin|库迪|CoCo都可|一点点|喜茶|奈雪|茶百道|古茗|沪上阿姨|正新鸡排|绝味|周黑鸭|煌上煌|沙县小吃|兰州拉面|兰州牛肉面|杨国福|张亮麻辣烫|吉野家|味千|真功夫|永和大王|必胜客|达美乐|赛百味|Subway|海底捞|西贝莜面村|呷哺呷哺|小肥羊|德克士|老乡鸡|真功夫|大家乐|大快活|美心MX|吉野家|摩斯汉堡|汉堡王|顶呱呱|八方云集|清心福全|50岚|可不可|迷客夏|龟记|康青龙|路易莎|cama', re.I)

def cuisine_of(tags):
    raw = (tags.get('cuisine') or '').strip().lower()
    if not raw: return ''
    out = []
    for tok in re.split(r'[;/,]', raw):
        tok = tok.strip()
        if not tok: continue
        cn = CUISINE_MAP.get(tok)
        if cn and cn not in out: out.append(cn)
    return '·'.join(out[:2])

def is_chain(tags, name):
    if tags.get('brand') or tags.get('brand:wikidata'): return True
    return bool(CHAIN_RE.search(name or ''))

# ---------------- 景点分类 ----------------
HIST_HINT = re.compile(r'古城|故城|古鎮|古镇|古村|古街|老街|古建筑|古建築|遗址|遺址|遗迹|遺跡|旧址|舊址|故居|旧居|舊居|舊宅|宗祠|祠堂|家庙|家廟|文庙|文廟|孔庙|孔廟|武庙|武廟|城隍庙|城隍廟|寺|庙|廟|庵|祠|宫|宮|观$|觀$|塔|陵|墓|城墙|城牆|城楼|城樓|城门|城門|古关|古關|长城|長城|关隘|關隘|楼$|樓$|阁$|閣$|书院|書院|会馆|會館|大院|府邸|王府|衙门|衙門|窑址|窯址|寨$|堡$|驿|驛|坊$|碑|纪念|紀念|历史|歷史|文物|考古|古墓|庄园|莊園|山庄|山莊|园林|園林|园$|園$|宫$|宮$|殿$|堂$|社$|里$|巷$|街$|石窟|千佛洞|摩崖|石刻|造像')
HUMAN_HINT = re.compile(r'博物馆|博物館|博物院|纪念馆|紀念館|陈列馆|陳列館|展览馆|展覽館|美术馆|美術館|艺术馆|藝術館|科技馆|科技館|规划馆|規劃館|图书馆|圖書館|大剧院|大劇院|剧院|劇院|音乐厅|音樂廳|文化馆|文化館|文化中心|非遗|非遺|民俗|展览|展覽|画院|畫院|艺术中心|藝術中心|体育馆|體育館|会展中心|會展中心|博览园|博覽園|博览馆|博覽館')
NATURE_HINT = re.compile(r'公园|公園|山|湖|江|河|海|湾|灣|岛|島|屿|嶼|滩|灘|瀑布|峡谷|峽谷|森林|湿地|濕地|草原|沙漠|泉|洞|溪|峰|岭|嶺|岩|池|潭|自然保护区|自然保護區|植物园|植物園|花园|花園|绿道|綠道|步道|田园|田園|农场|農場|牧场|牧場|氧吧|沙洲|渔村|漁村|半岛|半島|群岛|群島|溪谷|石林|溶洞|天坑|地缝|地縫|雪山|冰川|湖泊|湿地公园|濕地公園|国家森林公园|國家森林公園|原始森林|竹海|茶山|梯田|花海')
OTHER_HINT = re.compile(r'乐园|游乐|主题公园|度假区|影视城|水世界|海洋馆|水族馆|动物园|植物园|马戏|滑雪|滑草|漂流|温泉|小镇|商业街|步行街|夜市|综合体|乐园|体育|运动|营地|露营|农场|采摘|基地|港|码头|机场|车站')

HIST_SUB = {
    'ruins': '遗址', 'castle': '城堡', 'citywalls': '古城墙', 'city_gate': '城门', 'tower': '古塔', 'archaeological_site': '考古遗址',
    'tomb': '陵墓', 'memorial': '纪念地', 'monument': '纪念碑', 'heritage': '历史建筑', 'building': '历史建筑', 'house': '名人故居',
    'district': '历史街区', 'temple': '寺庙', 'fort': '古堡', 'manor': '庄园', 'palace': '宫殿', 'battlefield': '战场遗址',
    'abbey': '修道院', 'monastery': '寺院', 'church': '教堂', 'mosque': '清真寺', 'memorial_plaque': '纪念地',
}

def classify_spot(tags, name):
    """返回 (typeIdx, subLabel, scoreBase) 或 None"""
    t = tags.get('tourism'); h = tags.get('historic'); l = tags.get('leisure'); a = tags.get('amenity')
    if t == 'museum':
        base = 86
        if re.search(r'省|市|自治区|國家|国家|國立|国立|中国|中國|自然|科技|历史|歷史|革命|军事|軍事|民俗|地质|地質|敦煌|故宫|故宮|三星堆|兵马俑|兵馬俑', name): base += 8
        if re.match(r'^[\u4e00-\u9fff]{1,4}(县|區|区)?博物馆$|^[\u4e00-\u9fff]{1,4}(縣|區|区)?博物館$', name) and len(name) <= 7: base -= 10
        return (1, '博物馆', base)
    if t == 'gallery': return (1, '美术馆/展馆', 70)
    if t in ('zoo', 'aquarium'): return (3, '动物园/水族馆', 74)
    if t == 'theme_park': return (3, '主题乐园', 78)
    if t == 'viewpoint': return (2, '观景台', 34)
    if t == 'picnic_site': return None
    if t == 'attraction':
        if HUMAN_HINT.search(name): return (1, '人文场馆', 82)
        if HIST_HINT.search(name): return (0, '历史古迹', 80)
        if NATURE_HINT.search(name): return (2, '自然风光', 78)
        return (3, '特色游览', 68)
    if h:
        sub = HIST_SUB.get(h, '历史古迹')
        base = 76 if h in ('castle', 'ruins', 'archaeological_site', 'heritage', 'citywalls', 'district', 'temple', 'fort', 'manor', 'palace') else (70 if h in ('city_gate', 'tower', 'tomb', 'building') else 58)
        # 名人故居/旧址归历史类；历史建筑类里教堂归人文
        return (0, sub, base)
    if l == 'park': return (2, '公园', 66)
    if l == 'garden': return (2, '园林', 58)
    if l == 'nature_reserve': return (2, '自然保护区', 64)
    if a == 'place_of_worship':
        rel = tags.get('religion') or ''
        if re.search(r'教堂|基督|天主|福音|礼拜堂|church', name, re.I): return (1, '教堂', 46)
        if re.search(r'清真寺|礼拜寺', name): return (1, '清真寺', 46)
        return (0, '宗教古建', 42)
    return None

SPOT_NOISE = re.compile(r'^[\u4e00-\u9fff]{1,3}园$|展园|园博园.*园|^\S{1,7}(县|区|镇|村|乡).*长城|长城\s*\d+\s*段|段长城|^\S+段$|^G\d|^[0-9]+\s*号|施工|项目部|搅拌站|料场|工区|驻地|指挥部|便道|临时|拆迁|待建|规划中|新建|在建')
CHURCH_ETC = re.compile(r'教堂|清真寺')

def spot_ok_name(name, tags):
    if not name or len(name) > 26: return False
    if cjk_count(name) < 2: return False
    if SPOT_GENERIC.match(name): return False
    if BAD_NAME.match(name): return False
    if SPOT_NOISE.search(name): return False
    if re.match(r'^[\u4e00-\u9fff]{1,2}氏', name) and not re.search(r'祠|故居|旧居|墓|宅', name): return False
    # 过于细碎的物品/雕塑名
    if re.search(r'^(雕塑|塑像|雕像|铜像|石像|像|碑|石刻|摩崖石刻|题刻|石碑|界碑|界桩|石狮|石鼓|石桌|石凳)$', name): return False
    if len(name) <= 2 and not re.search(r'山|湖|江|河|海|寺|庙|塔|桥|楼|阁|宫|观|园|陵|祠|城|谷|洞|岛|湾|滩|泉|溪|峰|岭|岩|池|潭|门|关|街|巷|庄|寨|堡|坊|亭|台|殿|堂|坛|院|林|沙|漠|原|港|礁|屿|洲', name):
        return False
    return True

# ---------------- 抓取数据读取 ----------------
def load(fn):
    p = os.path.join(BASE, fn)
    if not os.path.exists(p): return []
    try:
        return json.load(open(p, encoding='utf-8'))['elements']
    except Exception:
        return []

def latlon(e):
    if 'lat' in e and 'lon' in e: return e['lat'], e['lon']
    c = e.get('center') or {}
    if 'lat' in c and 'lon' in c: return c['lat'], c['lon']
    return None, None

# ---------------- 城市归属：网格加速最近城市 ----------------
cities_meta = CITIES
CELL = 0.5
grid = collections.defaultdict(list)
for idx, c in enumerate(CITIES):
    grid[(int(math.floor(c['lat'] / CELL)), int(math.floor(c['lon'] / CELL)))].append(idx)

def nearest_city(lat, lon, max_km):
    gi, gj = int(math.floor(lat / CELL)), int(math.floor(lon / CELL))
    best, bestd = None, 1e9
    cosl = math.cos(math.radians(lat))
    for di in (-1, 0, 1):
        for dj in (-1, 0, 1):
            for idx in grid.get((gi + di, gj + dj), []):
                c = CITIES[idx]
                dy = (lat - c['lat']) * 111.0
                dx = (lon - c['lon']) * 111.0 * cosl
                d = math.sqrt(dx * dx + dy * dy)
                if d < bestd: bestd, best = d, idx
    if best is None or bestd > max_km: return None, None
    return best, bestd

# 每城临时池
food_pool = collections.defaultdict(list)   # idx -> list of (score, tuple)
spot_pool = collections.defaultdict(list)
stats = collections.Counter()

def add_food(e):
    t = e.get('tags') or {}
    lat, lon = latlon(e)
    if lat is None: stats['food_nopos'] += 1; return
    name = pick_zh(t, ('name:zh-Hans', 'name:zh', 'name', 'brand:zh', 'name:zh-Hant', 'official_name'))
    if not name or len(name) > 26 or cjk_count(name) < 2: stats['food_noname'] += 1; return
    if FOOD_GENERIC.match(name) or re.search(r'食堂|员工餐|职工餐|内部餐', name): stats['food_generic'] += 1; return
    if BAD_NAME.match(name) or re.search(r'[?？]', name): return
    amen = t.get('amenity'); cat = {'restaurant': 0, 'fast_food': 1, 'food_court': 2, 'cafe': 3}.get(amen, 0)
    cz = cuisine_of(t)
    label = cz or FOOD_BASE[cat]
    chain = is_chain(t, name)
    addr = clean_addr(t)
    idx, dist = nearest_city(lat, lon, 40)
    if idx is None: stats['food_far'] += 1; return
    # 大陆的「XX酒店 / 宾馆 / 旅馆」多为住宿设施内的餐饮或同名酒店，不作为本地美食门店推荐（港澳粤式「酒店」=酒楼除外）
    if cities_meta[idx]['prov'] not in ('香港', '澳门', '台湾') and re.search(r'酒店|宾馆|賓館|旅馆|旅館|旅社|公寓|民宿|招待所', name):
        stats['food_hotel'] += 1; return
    score = 0
    score += {'restaurant': 40, 'fast_food': 24, 'food_court': 20, 'cafe': 14}.get(amen, 10)
    if not chain: score += 30
    if addr: score += 16
    if cz: score += 10
    if 3 <= len(name) <= 12: score += 4
    if len(name) <= 2: score -= 10
    if re.search(r'^[\u4e00-\u9fff]{2,4}(小吃|餐|店|馆|坊|铺)$', name): score -= 6
    name_key = re.sub(r'\s+', '', name)
    food_pool[idx].append((score, name_key, round(lat, 4), round(lon, 4), label, addr, chain))

def add_spot(e):
    t = e.get('tags') or {}
    lat, lon = latlon(e)
    if lat is None: return
    name = pick_zh(t, ('name:zh-Hans', 'name:zh', 'name', 'name:zh-Hant', 'official_name'))
    name = name.replace('臺', '台') if '台湾' in (t.get('addr:province') or '') else name
    if not spot_ok_name(name, t): stats['spot_name'] += 1; return
    cls = classify_spot(t, name)
    if not cls: stats['spot_cls'] += 1; return
    tidx, sub, base = cls
    addr = clean_addr(t)
    idx, dist = nearest_city(lat, lon, 50)
    if idx is None: stats['spot_far'] += 1; return
    score = base
    if t.get('wikidata') or t.get('wikipedia'): score += 22
    if re.search(r'故宮|故宫|博物院|兵馬俑|兵马俑|长城|長城|西湖|泰山|黄山|黃山|九寨|张家界|張家界|布达拉|大昭寺|莫高窟|颐和园|頤和園|天坛|天壇|外滩|外灘|东方明珠|東方明珠|乐山大佛|樂山大佛|都江堰|平遥|平遙|丽江|麗江|鼓浪屿|鼓浪嶼|拙政园|拙政園|留园|留園|瘦西湖', name): score += 30
    if t.get('heritage') or t.get('heritage:operator'): score += 10
    if re.search(r'景区|景區|风景区|風景區|名胜区|名勝區|国家|國家|世界|AAAA|5A|4A', name): score += 8
    if addr: score += 5
    if re.search(r'^[\u4e00-\u9fff]{1,3}园$', name): score -= 25
    if tidx == 2 and re.search(r'^[\u4e00-\u9fff]{1,2}(山|湖|河)$', name): score -= 8
    name_key = re.sub(r'\s+', '', name)
    spot_pool[idx].append((score, name_key, round(lat, 4), round(lon, 4), tidx, sub, addr))

# 餐饮
for fn in ('raw_food_cn.json', 'raw_food_tw.json', 'raw_food_hk.json', 'raw_food_mo.json'):
    for e in load(fn): add_food(e)
# 景点：tourism / 历史 / 公园 / 宗教
for fn in ('raw_tour_cn.json', 'raw_hist_cn.json', 'raw_park_cn.json', 'raw_worship_cn.json', 'raw_tour_tw.json', 'raw_hist_tw.json', 'raw_park_tw.json', 'raw_worship_tw.json'):
    for e in load(fn): add_spot(e)

print('pools: food cities', len(food_pool), 'spot cities', len(spot_pool), stats)

# ---------------- 每城去重、挑选 ----------------
def dedupe_best(items, idx_time_pos):
    """按 name_key 去重，保留 score 最高（同分保留先出现）"""
    best = {}
    for it in items:
        k = it[1]
        if k not in best or it[0] > best[k][0]:
            best[k] = it
    out = list(best.values())
    out.sort(key=lambda x: (-x[0], x[1]))
    return out

FOOD_CAP = 30
SPOT_CAP = 18
DATA = collections.OrderedDict()
missing_food, missing_spot = [], []

for idx, c in enumerate(CITIES):
    f_all = dedupe_best(food_pool.get(idx, []), 1)
    s_all = dedupe_best(spot_pool.get(idx, []), 1)
    # 餐饮：独立门店优先，连锁只在独立门店不足时补充（最多 6 家）
    indep = [x for x in f_all if not x[6]]
    chains = [x for x in f_all if x[6]]
    chosen_f = indep[:FOOD_CAP]
    if len(indep) < 10:
        chosen_f = indep + chains[:min(6, 10 - len(indep))]
    # 景点：按类型 + 子类均衡挑选（每种类型 ≤7 个、同一子类 ≤4 个），总分优先
    chosen_s, per_type, per_sub = [], collections.defaultdict(int), collections.defaultdict(int)
    for it in s_all:
        if len(chosen_s) >= SPOT_CAP: break
        sub_key = (it[4], it[5])
        if per_type[it[4]] >= 8: continue
        if per_sub[sub_key] >= (5 if it[5] in ('博物馆', '人文场馆', '特色游览', '美术馆/展馆', '宗教古建', '寺庙', '教堂', '清真寺') else 6): continue
        chosen_s.append(it); per_type[it[4]] += 1; per_sub[sub_key] += 1
    if len(chosen_s) < SPOT_CAP:
        names = set(x[1] for x in chosen_s)
        for it in s_all:
            if len(chosen_s) >= SPOT_CAP: break
            if it[1] in names: continue
            chosen_s.append(it); names.add(it[1])

    if not chosen_f: missing_food.append(c['city'])
    if not chosen_s: missing_spot.append(c['city'])
    if not chosen_f and not chosen_s: continue
    foods_rows = [[x[1], x[5], x[2], x[3], x[4], 1 if x[6] else 0] for x in chosen_f]
    spots_rows = [[x[1], x[6], x[2], x[3], x[4], x[5]] for x in chosen_s]
    DATA[c['city']] = [c['prov'], foods_rows, spots_rows]

print('cities with data', len(DATA), 'food missing', len(missing_food), missing_food[:30])
print('spot missing', len(missing_spot), missing_spot[:30])

# ---------------- 生成 JS ----------------
lines = []
lines.append('/**')
lines.append(' * 全国开放地图场所库（离线，OpenStreetMap 开放数据派生）')
lines.append(' * ============================================================')
lines.append(' * 用途：让「当地美食推荐 / 当地景点推荐」在全国任意城市都能落到真实的门店与景点，')
lines.append(' *       无需任何 Key、无需联网；与 utils/poi-places.js（45 城精选库，含人均/门票/招牌）互补。')
lines.append(' *')
lines.append(' * 覆盖：34 个省级行政区、%d 个城市（china-regions.js 全部城市）；共 %d 家餐饮门店、%d 个景点场所。' % (len(DATA), sum(len(v[1]) for v in DATA.values()), sum(len(v[2]) for v in DATA.values())))
lines.append(' * 数据来源：OpenStreetMap（© OpenStreetMap contributors，ODbL 许可），经离线筛选、去重、分类整理；')
lines.append(' *       坐标为 WGS84 原始值（中国大陆境内与 gcj02 存在约 300~600 米偏移，仅作位置示意与地图打点，')
lines.append(' *       打开地图时由微信地图按名称/坐标展示）；地址为开放地图收录的门牌，未收录时为空字符串。')
lines.append(' * 边界：仅收录开放地图中有名称的场所，部分小城市门店较少；营业状态、价格、门票以现场为准。')
lines.append(' *')
lines.append(' * 数据结构（压缩数组，控制主包体积）：')
lines.append(' *   DATA[城市] = [省份简称, foods, spots]')
lines.append(' *   foods[i] = [名称, 地址, 纬度, 经度, 类别文案, 是否连锁(1/0)]')
lines.append(' *   spots[i] = [名称, 地址, 纬度, 经度, 类型下标(0历史类/1人文类/2自然景观/3其他), 子类文案]')
lines.append(' *')
lines.append(' * 依赖：无。调用方：utils/poi-db.js。')
lines.append(' */')
lines.append('')
lines.append("var SPOT_TYPES = ['历史类', '人文类', '自然景观', '其他'];")
lines.append('')
lines.append('var DATA = {')
keys = list(DATA.keys())
for i, k in enumerate(keys):
    row = DATA[k]
    s = '    ' + json.dumps(k, ensure_ascii=False) + ':' + json.dumps(row[0], ensure_ascii=False) + ','
    s = '    ' + json.dumps(k, ensure_ascii=False) + ':[' + json.dumps(row[0], ensure_ascii=False) + ','
    s += json.dumps(row[1], ensure_ascii=False, separators=(',', ':')) + ','
    s += json.dumps(row[2], ensure_ascii=False, separators=(',', ':')) + ']' + (',' if i < len(keys) - 1 else '')
    lines.append(s)
lines.append('};')
lines.append('')
lines.append('''/** 把输入城市名归一为库内键名（兼容「杭州市」「香港特别行政区」等写法） */
function keysOf(city) {
    var raw = String(city || '').trim();
    if (!raw) return [];
    var keys = [raw];
    var short = raw.replace(/(特别行政区|自治州|地区|盟|市|省)$/, '');
    if (short && keys.indexOf(short) < 0) keys.push(short);
    return keys;
}

/**
 * 取某城市的开放地图场所。
 * @param {string} city 城市名（如「芜湖」「芜湖市」）
 * @returns {null|{city, province, foods:Array, spots:Array}}
 */
function getCity(city) {
    var keys = keysOf(city);
    for (var i = 0; i < keys.length; i += 1) {
        var row = DATA[keys[i]];
        if (!row) continue;
        var foods = row[1].map(function (x) {
            return {
                name: x[0], address: x[1] || '', lat: x[2], lon: x[3], category: x[4],
                cuisine: x[4], chain: !!x[5], signature: '', avgPrice: null, osm: true,
            };
        });
        var spots = row[2].map(function (x) {
            return {
                name: x[0], address: x[1] || '', lat: x[2], lon: x[3],
                type: SPOT_TYPES[x[4]] || '其他', category: SPOT_TYPES[x[4]] || '其他',
                subtype: x[5] || '', highlight: '', ticket: '', osm: true,
            };
        });
        return { city: keys[i], province: row[0], foods: foods, spots: spots };
    }
    return null;
}

/** 是否收录该城市 */
function hasCity(city) { return !!getCity(city); }

/** 已收录城市列表 */
function listCities() { return Object.keys(DATA); }

module.exports = {
    SPOT_TYPES: SPOT_TYPES,
    DATA: DATA,
    getCity: getCity,
    hasCity: hasCity,
    listCities: listCities,
};
''')
out = '\n'.join(lines)
target = sys.argv[1] if len(sys.argv) > 1 else os.path.join(BASE, 'poi-nation.js')
with io.open(target, 'w', encoding='utf-8', newline='\n') as f:
    f.write(out)
print('written', target, len(out.encode('utf-8')) // 1024, 'KB')

# 统计覆盖（写一份摘要供检查）
summ = {'cities': len(DATA), 'foods': sum(len(v[1]) for v in DATA.values()), 'spots': sum(len(v[2]) for v in DATA.values()), 'missing_food': missing_food, 'missing_spot': missing_spot}
json.dump(summ, open(os.path.join(BASE, 'build_summary.json'), 'w', encoding='utf-8'), ensure_ascii=False)
