import sys, numpy as np, pandas as pd, warnings
warnings.filterwarnings('ignore')
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
from sklearn.metrics import log_loss

df = pd.read_csv(sys.argv[1]).sort_values('t').reset_index(drop=True)
DAY = 86_400_000
test_cut = df.t.max() - 25 * DAY
val_cut = test_cut - 20 * DAY
tr, va, te = df[df.t < val_cut], df[(df.t >= val_cut) & (df.t < test_cut)], df[df.t >= test_cut]
trva = df[df.t < test_cut]
print(f"matches: train {len(tr)}, validation {len(va)}, held-out test {len(te)} (newest 25 days)\n")

df['res'] = np.where(df.hg > df.ag, 0, np.where(df.hg == df.ag, 1, 2))
df['d_xg'] = df.xgh - df.xga; df['d_form_pts'] = df.fh_pts - df.fa_pts; df['d_gf'] = df.fh_gf - df.fa_gf; df['d_ga'] = df.fh_ga - df.fa_ga
df['tot_xg'] = df.xgh + df.xga; df['d_rest'] = df.fh_rest - df.fa_rest
EXTRA = ['sxgh','sxga','elo','eloh','eloa','d_xg','tot_xg','d_form_pts','d_gf','d_ga','fh_rest','fa_rest','d_rest','fh_p14','fa_p14','fh_gf','fh_ga','fa_gf','fa_ga']
BASE = ['ph','pd','pa','o15','o25','o35','btts','xgh','xga']
tr, va, te = df[df.t < val_cut], df[(df.t >= val_cut) & (df.t < test_cut)], df[df.t >= test_cut]
trva = df[df.t < test_cut]
lg = lambda p: np.log(np.clip(p, 0.01, 0.99) / (1 - np.clip(p, 0.01, 0.99)))

def feats(d, cols):
    X = d[cols].copy()
    for c in ['ph','pd','pa','o15','o25','o35','btts']: X[c] = lg(d[c] / 100)
    return X.values

def binary(name, pcol, y):
    base = te[pcol].values / 100
    res = {'Poisson (as is)': base}
    X = feats(trva, [pcol]); res['Poisson, recalibrated'] = make_pipeline(StandardScaler(), LogisticRegression(C=10)).fit(X, y(trva)).predict_proba(feats(te, [pcol]))[:, 1]
    cols = BASE + EXTRA
    lr = make_pipeline(StandardScaler(), LogisticRegression(C=0.3, max_iter=2000)).fit(feats(trva, cols), y(trva))
    res['Logistic regression + signals'] = lr.predict_proba(feats(te, cols))[:, 1]
    gb = HistGradientBoostingClassifier(max_depth=3, learning_rate=0.04, max_iter=600, l2_regularization=5, min_samples_leaf=200, early_stopping=False)
    gb.fit(feats(tr, cols), y(tr))
    best_n, best = 50, 9
    for n, p in enumerate(gb.staged_predict_proba(feats(va, cols)), 1):
        l = log_loss(y(va), p[:, 1])
        if l < best: best, best_n = l, n
    gb2 = HistGradientBoostingClassifier(max_depth=3, learning_rate=0.04, max_iter=best_n, l2_regularization=5, min_samples_leaf=200, early_stopping=False).fit(feats(trva, cols), y(trva))
    res[f'Gradient boosting ({best_n} trees)'] = gb2.predict_proba(feats(te, cols))[:, 1]
    yt = y(te)
    print(name, f'(base rate {yt.mean():.3f})')
    b0 = None
    for k, p in res.items():
        ll, br = log_loss(yt, p), np.mean((p - yt) ** 2)
        b0 = b0 or (ll, br)
        print(f'  {k:34s} logloss {ll:.4f}  Brier {br:.4f}  vs Poisson {100*(b0[0]-ll)/b0[0]:+.2f}%')
    print()

binary('Over 2.5 goals', 'o25', lambda d: (d.hg + d.ag > 2).astype(int).values)
binary('Both teams score', 'btts', lambda d: ((d.hg > 0) & (d.ag > 0)).astype(int).values)
binary('Over 1.5 goals', 'o15', lambda d: (d.hg + d.ag > 1).astype(int).values)
binary('Home win', 'ph', lambda d: (d.hg > d.ag).astype(int).values)

# 1X2 multiclass
cols = BASE + EXTRA
yt = df.loc[te.index, 'res'].values
P0 = te[['ph','pd','pa']].values / 100; P0 = P0 / P0.sum(1, keepdims=True)
lr = make_pipeline(StandardScaler(), LogisticRegression(C=0.3, max_iter=3000)).fit(feats(trva, cols), df.loc[trva.index, 'res'])
P1 = lr.predict_proba(feats(te, cols))
gb = HistGradientBoostingClassifier(max_depth=3, learning_rate=0.04, max_iter=200, l2_regularization=5, min_samples_leaf=200, early_stopping=False).fit(feats(trva, cols), df.loc[trva.index, 'res'])
P2 = gb.predict_proba(feats(te, cols))
print('Match result 1X2')
for k, P in [('Poisson (as is)', P0), ('Logistic regression + signals', P1), ('Gradient boosting (200 trees)', P2)]:
    ll = log_loss(yt, P, labels=[0, 1, 2]); acc = (P.argmax(1) == yt).mean()
    top = P.max(1) >= 0.6
    print(f'  {k:34s} logloss {ll:.4f}  pick accuracy {100*acc:.1f}%  | calls at >=60%: {top.sum()} hit {100*(P.argmax(1)[top]==yt[top]).mean():.1f}% (mean stated {100*P.max(1)[top].mean():.1f}%)')
