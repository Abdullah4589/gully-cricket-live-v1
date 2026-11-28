"""Fixture runner for the shared scoring contract. No database."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from app.engine import Engine, ScoringError, max_overs_per_bowler, play_valid, prepare_invalid
from app.schemas import TeamInput
from pydantic import ValidationError

ROOT = Path(__file__).resolve().parents[2]
VALID = sorted((ROOT / "contracts" / "fixtures" / "valid").glob("*.json"))
INVALID = sorted((ROOT / "contracts" / "fixtures" / "invalid").glob("*.json"))


def _load(path: Path) -> dict[str, Any]:
    loaded: dict[str, Any] = json.loads(path.read_text())
    return loaded


@pytest.mark.parametrize("path", VALID, ids=lambda path: path.name)
def test_valid_fixture(path: Path) -> None:
    fixture = _load(path)
    assert play_valid(fixture) == fixture["expect"]


@pytest.mark.parametrize("path", VALID, ids=lambda path: path.name)
def test_partnerships_match_the_card(path: Path) -> None:
    state = play_valid(_load(path))
    for innings in state["innings"]:
        pairs = innings["partnerships"]
        pair_runs = sum(pair["runs"] for pair in pairs)
        pair_balls = sum(pair["balls"] for pair in pairs)
        card_balls = sum(row["balls"] for row in innings["batting"])
        assert pair_runs == innings["runs"]
        assert pair_balls == card_balls
        scored: dict[str, int] = {}
        for pair in pairs:
            first = pair["batter1_id"]
            scored[first] = scored.get(first, 0) + pair["batter1_runs"]
            second = pair["batter2_id"]
            if second is not None:
                scored[second] = scored.get(second, 0) + pair["batter2_runs"]
            else:
                assert pair["batter2_runs"] == 0
                assert pair["batter2_balls"] == 0
        for row in innings["batting"]:
            assert scored.get(row["player_id"], 0) == row["runs"]


@pytest.mark.parametrize("path", INVALID, ids=lambda path: path.name)
def test_invalid_fixture(path: Path) -> None:
    fixture = _load(path)
    engine = prepare_invalid(fixture)
    assert engine.state() == fixture["expect"]
    with pytest.raises(ScoringError) as caught:
        engine.apply_ball(fixture["illegal"]["event"])
    assert caught.value.code == fixture["expect_error"]
    assert engine.state() == fixture["expect"]


def test_max_overs_per_bowler_and_enforcement() -> None:
    assert max_overs_per_bowler(1) == 1
    assert max_overs_per_bowler(5) == 1
    assert max_overs_per_bowler(10) == 2
    assert max_overs_per_bowler(20) == 4
    assert max_overs_per_bowler(50) == 10

    engine = Engine(
        {
            "overs": 5,
            "teams": [
                {
                    "id": "A",
                    "name": "A",
                    "players": [{"id": "a1", "name": "A1"}, {"id": "a2", "name": "A2"}],
                },
                {
                    "id": "B",
                    "name": "B",
                    "players": [
                        {"id": "b1", "name": "B1"},
                        {"id": "b2", "name": "B2"},
                        {"id": "b3", "name": "B3"},
                    ],
                },
            ],
            "toss_winner_team_id": "A",
            "toss_decision": "bat",
        }
    )
    engine.start_innings(
        {
            "innings_number": 1,
            "batting_team_id": "A",
            "bowling_team_id": "B",
            "striker_id": "a1",
            "non_striker_id": "a2",
            "opening_bowler_id": "b1",
        }
    )
    for seq in range(1, 7):
        engine.apply_ball(
            {
                "client_uuid": f"00000000-0000-4000-8000-00000000000{seq}",
                "seq": seq,
                "innings_number": 1,
                "striker_id": "a1",
                "non_striker_id": "a2",
                "bowler_id": "b1",
                "runs_bat": 0,
                "extra_type": None,
                "extra_runs": 0,
                "wicket_type": None,
                "dismissed_id": None,
                "fielder_id": None,
            }
        )
    for seq in range(7, 13):
        engine.apply_ball(
            {
                "client_uuid": f"00000000-0000-4000-8000-0000000000{seq:02d}",
                "seq": seq,
                "innings_number": 1,
                "striker_id": "a2",
                "non_striker_id": "a1",
                "bowler_id": "b2",
                "runs_bat": 0,
                "extra_type": None,
                "extra_runs": 0,
                "wicket_type": None,
                "dismissed_id": None,
                "fielder_id": None,
            }
        )
    with pytest.raises(ScoringError) as caught:
        engine.apply_ball(
            {
                "client_uuid": "00000000-0000-4000-8000-000000000099",
                "seq": 13,
                "innings_number": 1,
                "striker_id": "a1",
                "non_striker_id": "a2",
                "bowler_id": "b1",
                "runs_bat": 0,
                "extra_type": None,
                "extra_runs": 0,
                "wicket_type": None,
                "dismissed_id": None,
                "fielder_id": None,
            }
        )
    assert caught.value.code == "bowler_over_limit"


def test_team_schema_max_11_and_roles() -> None:
    players_11 = [{"id": f"p{i}", "name": f"Player {i}"} for i in range(1, 12)]
    valid = TeamInput.model_validate(
        {
            "id": "T1",
            "name": "Karachi XI",
            "players": players_11,
            "captain_id": "p1",
            "wicket_keeper_id": "p2",
        }
    )
    assert len(valid.players) == 11

    with pytest.raises(ValidationError):
        TeamInput.model_validate(
            {
                "id": "T1",
                "name": "Too Many",
                "players": players_11 + [{"id": "p12", "name": "Player 12"}],
            }
        )

    with pytest.raises(ValidationError):
        TeamInput.model_validate(
            {
                "id": "T1",
                "name": "Bad Captain",
                "players": players_11[:2],
                "captain_id": "not-on-team",
            }
        )
