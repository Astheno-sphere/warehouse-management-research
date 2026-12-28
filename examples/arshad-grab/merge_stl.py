# Rebuild single STL: python3 merge_stl.py
parts=[]
for i in range(1,13):
 t=open(f'warehouse_robot.main_design.part{i:02d}.stl').read().splitlines(True); parts+=t[1:-1]
open('warehouse_robot.main_design.stl','w').write('solid warehouse_robot\n'+''.join(parts)+'endsolid warehouse_robot\n')
print('merged',len(parts)//7,'facets')
