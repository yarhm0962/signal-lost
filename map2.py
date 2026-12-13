W,H = 48,36
g = [['#']*W for _ in range(H)]
def room(x0,y0,x1,y1,ch='.'):
    for y in range(y0,y1+1):
        for x in range(x0,x1+1): g[y][x]=ch
def corr(x0,y0,x1,y1,ch='.'):
    for y in range(min(y0,y1),max(y0,y1)+1):
        for x in range(min(x0,x1),max(x0,x1)+1): g[y][x]=ch

room(2,29,8,33)        # A start bunk
corr(9,30,44,31)       # B south corridor
room(18,14,29,21)      # C hub
for px,py in [(21,16),(21,19),(26,16),(26,19)]: g[py][px]='#'
room(22,17,25,18,'~')  # hub pool
room(3,16,10,22)       # D generator hall
corr(11,19,17,20)      # D->hub
room(3,10,7,13)        # E west elect
corr(4,14,4,15)        # D->E
room(7,4,14,9)         # F labs
room(2,4,5,6)          # F2 NW elect
corr(6,5,6,5)          # labs<->F2 door
corr(8,10,9,12)        # labs->E
corr(15,5,31,6)        # G north corridor
room(33,4,44,10)       # H server farm
corr(32,5,32,5)        # G->H door
corr(36,11,37,21)      # I east corridor
room(30,12,33,14)      # J breaker3 room
corr(34,13,35,13)      # J->I
corr(30,19,35,20)      # I->hub
room(40,17,45,20)      # K elevator vestibule
corr(38,18,39,19)      # I->K
room(12,24,15,27)      # L storage
corr(14,28,14,28)      # L->B door
corr(16,21,17,29)      # B->hub west spine
room(22,24,27,27)      # M maintenance
corr(25,22,25,23)      # hub->M
room(2,25,7,27,'~')    # O flooded utility
corr(5,28,5,28)        # O->A door

# doors (single cells; become 'D')
doors = [(6,5),(4,14),(11,19),(32,5),(36,11),(34,13),(30,19),(38,18),(14,28),(5,28),(25,22)]
narrow = [(11,20),(37,11),(30,20),(38,19)]  # widen-points turned back to wall
for x,y in doors: g[y][x]='D'
for x,y in narrow: g[y][x]='#'

# grate floors (loud metal steps)
for x,y in [(36,14),(37,15),(36,16),(24,25),(25,26)]: g[y][x]='G'
# start & POI floor markers
g[31][4]='@'
g[21][9]='1'   # fuse1
g[5][8]='2'    # fuse2
g[8][42]='3'   # fuse3
g[11][4]='b'   # breaker1 floor (panel on north wall)
g[5][3]='b'    # breaker2
g[13][31]='b'  # breaker3
assert g[18][46]=='#' and g[19][46]=='#'  # elevator mouth cells in the east wall
g[18][46]='V'; g[19][46]='V'
ent_spawn=(43,19)

# wall skins by zone (walk walls, pick texture char)
def zone(x,y):
    if 32<=x<=45 and 3<=y<=11: return 'S'
    if 17<=x<=30 and 13<=y<=22: return 'T'
    if 15<=x<=44 and 29<=y<=32: return 'T'
    if 1<=x<=12 and 9<=y<=24: return 'M'
    if 35<=x<=47 and 16<=y<=21: return 'W'
    if 1<=x<=17 and 3<=y<=13: return 'P'
    if 20<=x<=28 and 23<=y<=28: return 'M'
    if 11<=x<=18 and 23<=y<=29: return 'M'
    return '#'
for y in range(H):
    for x in range(W):
        if g[y][x]=='#': g[y][x]=zone(x,y)

rows=[''.join(r) for r in g]
open('map2.txt','w').write('\n'.join(rows))
# validate: BFS from start over non-wall (D,V treat passable for connectivity)
S=None
for y in range(H):
    for x in range(W):
        if rows[y][x]=='@': S=(x,y)
wallset=set('#')
from collections import deque
seen=set([S]); q=deque([S])
while q:
    x,y=q.popleft()
    for dx,dy in ((1,0),(-1,0),(0,1),(0,-1)):
        nx,ny=x+dx,y+dy
        if 0<=nx<W and 0<=ny<H and (nx,ny) not in seen and rows[ny][nx] not in wallset:
            seen.add((nx,ny)); q.append((nx,ny))
floorcount=sum(1 for y in range(H) for x in range(W) if rows[y][x] not in wallset)
print('floor cells:',floorcount,'reachable:',len(seen))
unreach=[(x,y,rows[y][x]) for y in range(H) for x in range(W) if rows[y][x] not in wallset and (x,y) not in seen]
print('unreachable:',unreach[:10])
for name,c in [('fuse1','1'),('fuse2','2'),('fuse3','3'),('brk','b'),('elev','e')]:
    pts=[(x,y) for y in range(H) for x in range(W) if rows[y][x]==c]
    ok=all(p in seen for p in pts)
    print(name,pts,'reachable' if ok else 'UNREACHABLE')
print('\n'.join(rows))
