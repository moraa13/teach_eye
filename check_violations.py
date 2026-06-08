import sys
sys.path.insert(0, r'C:\Users\Аслан\TeachEye')
from shared.socratic_bank import SOCRATIC, count_words

violations = []
for key, replies in SOCRATIC.items():
    for r in replies:
        wc = count_words(r)
        if not (7 <= wc <= 10):
            violations.append((key, r, wc))

# Write to file to avoid encoding issues
with open(r'C:\Users\Аслан\TeachEye\violations.txt', 'w', encoding='utf-8') as f:
    for key, r, wc in violations:
        f.write(f'{key}: {wc} words | {r}\n')

print(f'Found {len(violations)} violations out of {sum(len(v) for v in SOCRATIC.values())} total replies')
print('Details written to violations.txt')
