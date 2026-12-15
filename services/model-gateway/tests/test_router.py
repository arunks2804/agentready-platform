import random

from model_gateway.catalog import Model
from model_gateway.registry import VersionStats
from model_gateway.router import Candidate, pick


def m(name, prior=2, price=1.0, tps=50):
    return Model(name=name, provider="p", litellm=f"p/{name}", price_in=price, price_out=price, prior=prior, tps=tps)


def s(name, succ, fail, f1=None):
    return VersionStats("a", name, "v", succ + fail, succ, fail, f1, None, None, None)


def test_no_track_record_uses_prior():
    c = [Candidate(m("small", prior=1), "v1", None), Candidate(m("big", prior=3), "v2", None)]
    assert pick(c).model.name == "big"


def test_good_version_wins_most_of_the_time():
    rng = random.Random(7)
    good = Candidate(m("good"), "v1", s("good", 45, 5))
    bad = Candidate(m("bad"), "v2", s("bad", 5, 45))
    wins = sum(pick([good, bad], rng).model.name == "good" for _ in range(500))
    assert wins > 480


def test_untried_version_still_gets_explored():
    rng = random.Random(1)
    known = Candidate(m("known"), "v1", s("known", 6, 4))
    new = Candidate(m("new"), "v2", None)
    picks = [pick([known, new], rng).model.name for _ in range(500)]
    assert 50 < picks.count("new") < 450


def test_f1_weights_quality():
    rng = random.Random(3)
    high = Candidate(m("high"), "v1", s("high", 20, 0, f1=0.9))
    low = Candidate(m("low"), "v2", s("low", 20, 0, f1=0.3))
    assert sum(pick([high, low], rng).model.name == "high" for _ in range(500)) > 450


def test_cheaper_breaks_ties():
    rng = random.Random(5)
    cheap = Candidate(m("cheap", price=0.1), "v1", s("cheap", 30, 10))
    pricey = Candidate(m("pricey", price=10.0), "v2", s("pricey", 30, 10))
    assert sum(pick([cheap, pricey], rng).model.name == "cheap" for _ in range(500)) > 300
