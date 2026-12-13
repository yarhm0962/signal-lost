W,H = 32,24
g = [['#']*W for _ in range(H)]
def rect(x0,y0,x1,y1,ch):
    for y in range(y0,y1+1):
        for x in range(x0,x1+1): g[y][x]=ch
def D(x,y): g[y][x]='d'

rect(1,1,30,2,'.'); rect(1,12,30,13,'.'); rect(1,22,30,22,'.')
rect(1,1,2,22,'.'); rect(29,1,30,22,'.'); rect(15,1,16,22,'.')

rect(4,4,7,7,'.')            # start room
rect(9,4,13,10,'x')          # server room
for y in range(4,11): g[y][8]='#'
D(8,6); D(6,3); D(3,6); D(14,9); D(12,11)
g[10][12]='B'; g[6][13]='F'; g[5][5]='S'

rect(18,4,27,10,'.')
g[5][22]='#'; g[5][23]='#'; g[6][22]='#'; g[6][23]='#'
for x in (19,20,21,23,24,25,26): g[7][x]='#'
for x in (21,22,23,24,25): g[9][x]='#'
D(24,3); D(17,6); D(28,8); D(20,11)

rect(4,15,8,19,'w')          # flooded pool
g[17][6]='g'; g[17][7]='g'
for y in range(15,21): g[y][9]='#'
D(9,16)
rect(10,15,13,20,'.')        # BL east corridor
D(14,17); D(3,17); D(7,21)
g[16][12]='B'; g[19][5]='F'

rect(18,15,22,18,'g')        # maintenance
rect(24,15,26,17,'.')        # antechamber
for y in range(15,21): g[y][23]='#'
D(19,14); D(23,16)
g[16][25]='E'
rect(18,19,22,20,'g')
g[20][20]='B'; g[15][21]='F'
D(21,21)

rows = [''.join(r) for r in g]
for i,r in enumerate(rows): print('%2d'%i, len(r), r)
print('JS:')
for r in rows: print('"%s",'%r)

from collections import deque
walk = set('.wgxBFESd')
def idx(x,y): return y*W+x
start=None; targets={}
for y in range(H):
    for x in range(W):
        c=rows[y][x]
        if c=='S': start=(x,y)
        if c in 'FBE': targets[(x,y)]=c
print('start',start,'targets',targets)
seen={idx(*start)}; q=deque([start])
while q:
    x,y=q.popleft()
    for dx,dy in ((1,0),(-1,0),(0,1),(0,-1)):
        nx,ny=x+dx,y+dy
        if 0<=nx<W and 0<=ny<H and idx(nx,ny) not in seen and rows[ny][nx] in walk:
            seen.add(idx(nx,ny)); q.append((nx,ny))
ok=True
for (x,y),c in targets.items():
    if idx(x,y) not in seen: print('UNREACHABLE',c,(x,y)); ok=False
print('reachable:',len(seen),'OK' if ok else 'FAIL')
floors=[(x,y) for y in range(H) for x in range(W) if rows[y][x] in '.wgx']
bad=[p for p in floors if idx(*p) not in seen]
print('unreachable floor:',bad,'count',len(bad))
doors=[(x,y) for y in range(H) for x in range(W) if rows[y][x]=='d']
for (x,y) in doors:
    uw = rows[y-1][x]=='#'; dw = rows[y+1][x]=='#'
    lw = rows[y][x-1]=='#'; rw = rows[y][x+1]=='#'
    v = uw and dw; h = lw and rw
    a=rows[y-1][x] in walk; b=rows[y+1][x] in walk; l=rows[y][x-1] in walk; r=rows[y][x+1] in walk
    print('door',(x,y),'xplane' if v else ('yplane' if h else '?'),'conn ok' if (a or b) and (l or r) else 'NOCONN')
