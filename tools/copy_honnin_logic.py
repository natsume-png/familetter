# functions/lib/honnin.js（サーバーの計算の部品）を、ブラウザで読める場所 docs/honnin/logic.js へコピーする。
# Firebase Hosting に置かれるのは docs/ の中だけなので、同じ部品のコピーを docs/ に置く。
# functions/lib/honnin.js を直したら、必ずこれを動かす。試験（tests/honnin/test_honnin.py）が、2つが同じかを確かめる。
#   python3 tools/copy_honnin_logic.py
import os, shutil
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = os.path.join(ROOT, 'functions', 'lib', 'honnin.js')
dst = os.path.join(ROOT, 'docs', 'honnin', 'logic.js')
shutil.copyfile(src, dst)
print('コピーした:', dst)
