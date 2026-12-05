#!/usr/bin/env python3
# Task authoring: ADL's grader reads top-level TAP results (verifyTestRun), so describe() blocks are flattened into
# top-level tests. A describe's body is indented: the first column-0 `});` after it is its closing line.
import re, sys
for p in sys.argv[1:]:
    out, pending = [], False
    for l in open(p).read().split('\n'):
        if re.match(r"^describe\(.*\{\s*$", l):
            pending = True
            continue
        if pending and l == '});':
            pending = False
            continue
        out.append(l)
    s = '\n'.join(out).replace("import { test, describe } from 'node:test';", "import { test } from 'node:test';")
    open(p, 'w').write(s)
