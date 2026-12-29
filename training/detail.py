"""Learn local luma reconstruction on synthetic edges and textures only.
Run with numpy and opencv-python. No access to photographs or network.
The classifier partitions by horizontal/vertical/diagonal orientation, local
variation and coherence. Each expert predicts a residual on a 5x5 patch.
"""
from pathlib import Path
import numpy as np, cv2, json
rng=np.random.default_rng(61025)
cv2.setNumThreads(1)
def examples():
    N=152
    y,x=np.indices((N,N),dtype=np.float32)
    image=np.full((N,N),rng.uniform(60,192),np.float32)
    for j in range(44):
        a,b=rng.integers(N,size=2).tolist()
        value=rng.uniform(18,237)
        if j%3:
            cv2.ellipse(image,(a,b),tuple(rng.integers(3,52,size=2).tolist()),rng.uniform(0,180),0,360,value,-1)
        else:cv2.line(image,(a,b),tuple(rng.integers(N,size=2).tolist()),value,int(rng.integers(1,5)))
    image=cv2.GaussianBlur(image,(5,5),rng.uniform(.35,1.1))
    image+=rng.uniform(0,23)*np.sin(x*rng.uniform(-1.25,1.25)+y*rng.uniform(-1.25,1.25))
    for k in (3,11,37,79):
        image+=cv2.resize(rng.normal(0,7,(k,k)).astype(np.float32),(N,N),interpolation=cv2.INTER_CUBIC)
    target=np.clip(image,1,254)
    observed=cv2.GaussianBlur(target,(7,7),rng.uniform(.42,1.27))
    observed=np.clip(np.round(observed+rng.normal(0,rng.uniform(.15,3.2),observed.shape)),0,255)
    samples=np.lib.stride_tricks.sliding_window_view(observed,(5,5)).reshape(-1,25)
    Z=samples-samples[:,12:13]
    G=np.abs(Z[:,[13,17,18,16]]-Z[:,[11,7,6,8]])
    G[:,2:]*=.707
    strength=np.abs(Z[:,[11,13,7,17]]).sum(axis=1)
    bucket=np.searchsorted([5,11,22,46,95],strength,side='right')
    idx=G.argmax(axis=1) + 4*(G.max(axis=1)*1.7>strength) + 8*bucket
    return Z,target[2:-2,2:-2].ravel()-samples[:,12],idx
A=np.zeros((48,25,25))
B=np.zeros((48,25))
for _ in range(156):
    X,y,k=examples()
    for i in np.unique(k):
        mask=k==i; U=X[mask,:]
        A[i]+=U.T@U
        B[i]+=U.T@y[mask]
W=np.stack([np.linalg.solve(a+np.eye(25)*(1e3+1e-4*a.trace()),b) for a,b in zip(A,B)])
test=[]
for _ in range(12):
    X,y,k=examples()
    pred=np.clip(np.einsum('ij,ij->i',W[k],X),-20,20)
    test.append([(y*y).mean(),((pred-y)**2).mean()])
print('Synthetic held-out MSE (before/after)',np.mean(test,axis=0),flush=True)
Path(__file__).resolve().parents[1].joinpath('detail-weights.js').write_text(
    '// Rebuild from training/detail.py with synthetic patterns.\nconst detailWeights='+json.dumps(W.round(7).tolist(),separators=(',',':'))+';\nif(typeof module!=="undefined")module.exports=detailWeights;\n')
