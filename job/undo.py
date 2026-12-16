import sys
path, old, new = sys.argv[1], sys.argv[2], sys.argv[3]
s = open(path).read()
if s.count(old) != 1:
    print(f"UNDO NOT APPLIED: {old!r} found {s.count(old)} times in {path}")
    sys.exit(2)
open(path, 'w').write(s.replace(old, new))
