import glob
out=['solid arshad-sort']
for f in sorted(glob.glob('sort.part*.stl')):
 out += [l for l in open(f).read().splitlines() if not l.startswith(('solid','endsolid'))]
out.append('endsolid arshad-sort');open('sort.stl','w').write('\n'.join(out))
