# Valores de referencia para tests/estadistica.test.mjs (HU14).
# Uso: python tests/estadistica-referencias.py   (probado con scipy 1.16.0 y numpy 2.5.1)
# Imprime JSON; los números se copian a mano en el test, con la llamada de origen.
import json
import numpy as np
from scipy import stats

# Conjuntos fijos (tipo puntajes SUS, con empates)
A = [72.5, 85, 67.5, 90, 77.5, 62.5, 80, 85, 70, 95, 57.5, 75]
B = [65, 70, 52.5, 80, 60, 67.5, 72.5, 55, 62.5, 77.5, 50, 70, 65, 85, 47.5]
# Asimétrico (no normal) y uno pequeño (n = 5, rama n <= 11 de Royston)
C = [10, 12, 11, 13, 12, 14, 11, 15, 13, 40, 12, 55, 11, 13, 70, 12, 14, 11, 12, 90]
D = [2.1, 3.4, 1.9, 5.6, 2.8]
# Tablas de contingencia (familia × grupo), la primera con una fila vacía
T1 = [[4, 4], [5, 2], [0, 0], [1, 4], [4, 2], [4, 4], [5, 2], [2, 2]]
T2 = [[12, 5], [7, 9], [3, 11]]

def desc(x):
    x = np.array(x, dtype=float)
    lo, hi = stats.t.interval(0.95, len(x) - 1, loc=x.mean(), scale=stats.sem(x))
    return {
        "media": x.mean(), "de": x.std(ddof=1), "mediana": float(np.median(x)),
        "q1": float(np.percentile(x, 25)), "q3": float(np.percentile(x, 75)),
        "ic95": [lo, hi],
    }

def sw(x):
    r = stats.shapiro(x)
    return {"W": r.statistic, "p": r.pvalue}

def comparar(x, y):
    lv = stats.levene(x, y, center="mean")
    st = stats.ttest_ind(x, y, equal_var=True)
    we = stats.ttest_ind(x, y, equal_var=False)
    mw = stats.mannwhitneyu(x, y, alternative="two-sided", use_continuity=True, method="asymptotic")
    n1, n2 = len(x), len(y)
    sp = np.sqrt(((n1 - 1) * np.var(x, ddof=1) + (n2 - 1) * np.var(y, ddof=1)) / (n1 + n2 - 2))
    # z de la U con corrección por continuidad, recuperado del p: r = |z| / sqrt(N)
    z = stats.norm.isf(mw.pvalue / 2)
    return {
        "levene": {"F": lv.statistic, "p": lv.pvalue},
        "student": {"t": st.statistic, "gl": st.df, "p": st.pvalue},
        "welch": {"t": we.statistic, "gl": we.df, "p": we.pvalue},
        "mw": {"U": mw.statistic, "p": mw.pvalue, "r": z / np.sqrt(n1 + n2)},
        "d": (np.mean(x) - np.mean(y)) / sp,
    }

def chi(t):
    t = np.array([f for f in t if sum(f) > 0])
    r = stats.chi2_contingency(t, correction=False)
    return {"chi2": r.statistic, "gl": int(r.dof), "p": r.pvalue, "pctBajo": float((r.expected_freq < 5).mean())}

print(json.dumps({
    "desc": {"A": desc(A), "B": desc(B), "D": desc(D)},
    "shapiro": {"A": sw(A), "B": sw(B), "C": sw(C), "D": sw(D)},
    "AB": comparar(A, B), "AC": comparar(A, C),
    "chi": {"T1": chi(T1), "T2": chi(T2)},
}, indent=1, default=float))
