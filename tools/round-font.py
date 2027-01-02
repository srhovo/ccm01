"""Make the self-hosted display subset. Requires fonttools + brotli.
Usage: python3 tools/round-font.py /path/to/Maiyuan.ttf
"""
from pathlib import Path
from hashlib import sha256
from fontTools import subset
from fontTools.ttLib import TTFont
import sys, re

base = Path(__file__).resolve().parent.parent
path = Path(sys.argv[1])
if sha256(path.read_bytes()).hexdigest() != '94ea78c51086b1ea58c1744784b2335dea2c5ef1c5193b80e02c7d46b8e0283f':
    raise ValueError('Expected KNMaiyuan Regular from toolbox')
font = TTFont(path, recalcTimestamp=False)
options = subset.Options()
options.hinting = False
options.layout_features = []
options.name_IDs = [0,1,2,3,4,5,6,8,9,11,13,14]
# Restrict the subset to short headings and labels. Personal names and
# long descriptions fall back to the platform's Chinese font.
text = ('晴雪俱乐部小栗阿梨青柚老板我的账单消费充值全部小票礼物调整部分退款个人装扮记一笔记录设置'
        '蜜桃来信紫绒铃音云端邮局添加编辑资料设备备份数据存储与恢复查看明细核对每笔分单扣款'
        '发码绑定邀请示例授权撤销归档选择姓名基本信息余额会员当日今天汇总日期范围最早本月完整'
        '确认到账交易处理发布消息账户和权益公告主题试穿体验活动原价折优惠绑定本机只读申请等待'
        '谢谢你来玩下次见感谢的支持期待再会快乐常用项目设置名称手动计算空还没有符合条件加油'
        '按单价输出切换历史生成复制管理保存图文模板预览分享更改变更示例变动新增排序没有找到'
        '领取匹配订单整理已成功清空提醒开通查核推广无法打开本地账号审核邀请过期详情修改姓名')
for file in sorted((base/'src').glob('*.html')):
    html=file.read_text()
    for part in re.findall(r'<(?:h[1-3]|legend|nav)\b[^>]*>(.*?)</(?:h[1-3]|legend|nav)>',html,re.S):
        text += re.sub(r'<[^>]+>', '',part)
chars = set(re.findall('[\u3400-\u9fff]',text))
s = subset.Subsetter(options=options)
s.populate(text=''.join(sorted(chars)))
s.subset(font)
family='CCM Round'
for rec in font['name'].names:
    values={1:family,2:'Regular',3:'CCM01 Round Display 1.0',4:family,6:'CCMRound'}
    if rec.nameID in values:
        rec.string=values[rec.nameID].encode(rec.getEncoding(),errors='replace')
font['name'].setName((base/'assets/OFL-Maiyuan.txt').read_text(),13,3,1,0x409)
font.flavor='woff2'
out=base/'assets/round.woff2'
font.save(out)
check=TTFont(out)
missing = chars-set(map(chr,check.getBestCmap()))
assert not missing, missing
assert 'OPEN FONT LICENSE' in check['name'].getDebugName(13).upper()
print('Round display subset',len(chars),'characters',out.stat().st_size,'bytes')
