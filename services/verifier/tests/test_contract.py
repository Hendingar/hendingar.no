"""The one contract we cannot make a compiler enforce.

`packages/core/src/verification.ts` is the single source of truth for the check names (CLAUDE.md
rule 1). Python cannot import it, so this test reads the file and asserts the two lists agree.
Without it, renaming a check in TypeScript would silently produce rows this service never writes.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import get_args

from verifier.models import CategorySlug, CheckName, Verdict

_CORE = Path(__file__).resolve().parents[3] / "packages" / "core" / "src" / "verification.ts"
_COVERAGE_TS = Path(__file__).resolve().parents[3] / "packages" / "core" / "src" / "coverage.ts"
_TAXONOMY_TS = Path(__file__).resolve().parents[3] / "packages" / "core" / "src" / "taxonomy.ts"


def _string_array(name: str) -> list[str]:
    source = _CORE.read_text(encoding="utf-8")
    match = re.search(rf"export const {name} = \[(.*?)\] as const;", source, re.DOTALL)
    assert match, f"{name} not found in {_CORE}"
    return re.findall(r"'([^']+)'", match.group(1))


def test_check_names_match_core() -> None:
    assert _string_array("VERIFICATION_CHECKS") == list(get_args(CheckName))


def test_verdicts_match_core() -> None:
    assert _string_array("VERIFICATION_VERDICTS") == list(get_args(Verdict))


def test_confidence_floor_matches_core() -> None:
    """Both sides gate publication and contributions on the same confidence floor."""
    from verifier.verify import CONFIDENCE_FLOOR

    source = _CORE.read_text(encoding="utf-8")
    match = re.search(r"export const VERIFICATION_CONFIDENCE_FLOOR = (\d+);", source)
    assert match, f"VERIFICATION_CONFIDENCE_FLOOR not found in {_CORE}"
    assert int(match.group(1)) == CONFIDENCE_FLOOR


def test_categories_match_core() -> None:
    """Every category the app can send, because one the service does not know is a 422.

    Not a wrong answer — no answer. `kino` was added to `packages/core` on 2026-10-13 and not
    here, and from the next morning every weekend with a film in it failed the kurator's request
    validation outright: three nightly runs reported "ikkje tilgjengeleg" while a stale selection
    stayed on the front page. A submitted film, an appeal or a suggested text about one would have
    failed the same way, since all of them carry a category.
    """
    source = _TAXONOMY_TS.read_text(encoding="utf-8")
    match = re.search(r"export const CATEGORY_SLUGS = \[(.*?)\] as const;", source, re.DOTALL)
    assert match, f"CATEGORY_SLUGS not found in {_TAXONOMY_TS}"
    assert re.findall(r"'([^']+)'", match.group(1)) == list(get_args(CategorySlug))


def test_the_extraction_prompts_offer_every_category() -> None:
    """The model picks from the list it is shown, so a category missing from the prompt is one
    it is never asked to choose — the schema would allow `kino` and the brief would not mention it.
    """
    from verifier import extract

    briefs = [
        value
        for value in vars(extract).values()
        if isinstance(value, str) and "Kategoriar:" in value
    ]
    assert briefs, "no extraction brief lists the categories"
    for brief in briefs:
        listed = brief.split("Kategoriar:", 1)[1].replace("\n", " ").rstrip(".")
        assert [c.strip() for c in listed.split(",")] == list(get_args(CategorySlug))


def test_covered_municipalities_match_core() -> None:
    """The area we publish, agreed between the two languages that both decide it.

    `services/verifier` refuses an event outside the area and `app/` refuses to let an appeal
    overturn that; both read their own copy of the list. A municipality added on one side only
    would mean the check rejects an event the appeal route is happy to publish, or the reverse —
    and neither would fail a test or log anything.
    """
    from verifier.coverage import COVERED_MUNICIPALITIES

    source = _COVERAGE_TS.read_text(encoding="utf-8")
    match = re.search(
        r"export const COVERED_MUNICIPALITIES = \[(.*?)\] as const;", source, re.DOTALL
    )
    assert match, f"COVERED_MUNICIPALITIES not found in {_COVERAGE_TS}"
    assert re.findall(r"'([^']+)'", match.group(1)) == list(COVERED_MUNICIPALITIES)


def test_covered_places_match_core() -> None:
    """The village and postal-town names too, because they are what decides most submissions.

    Compared as a flat set: which municipality a place belongs to matters to the reasoning we
    show, but a name known to only one of the two copies is the drift that changes a verdict.
    """
    from verifier.coverage import COVERED_PLACES

    source = _COVERAGE_TS.read_text(encoding="utf-8")
    block = source.split("export const COVERED_PLACES", 1)[1].split("\n};", 1)[0]
    ours = {place for places in COVERED_PLACES.values() for place in places}
    assert set(re.findall(r"'([^']+)'", block)) == ours


def test_uncommitted_place_words_match_core() -> None:
    """The list that decides "we cannot tell" rather than "not here".

    Drift here is the expensive direction: a county name present in one copy and missing from the
    other turns a submission that should come back to its sender into a rejection.
    """
    from verifier.coverage import UNCOMMITTED_PLACE_WORDS

    source = _COVERAGE_TS.read_text(encoding="utf-8")
    match = re.search(
        r"export const UNCOMMITTED_PLACE_WORDS = \[(.*?)\] as const;", source, re.DOTALL
    )
    assert match, f"UNCOMMITTED_PLACE_WORDS not found in {_COVERAGE_TS}"
    assert set(re.findall(r"'([^']+)'", match.group(1))) == set(UNCOMMITTED_PLACE_WORDS)


def test_crop_box_fields_match_the_shared_schema():
    """The crop endpoint's box is validated against `thumbnailCropSchema` in packages/core.

    Zod strips what a schema does not name, so a box that gained a field here — a rotation, say —
    would arrive in the browser with that field silently gone, and the crop would be applied as if
    it had never been asked for. Same failure mode as the extraction fields below, one call newer.
    """
    from verifier.models import ThumbnailCrop

    validation = (
        Path(__file__).resolve().parents[3] / "packages" / "core" / "src" / "validation.ts"
    ).read_text(encoding="utf-8")
    schema = validation.split("export const thumbnailCropSchema", 1)[1].split("\n});", 1)[0]

    missing = [
        field
        for field in ThumbnailCrop.model_fields
        if not re.search(rf"^\s*{re.escape(field)}\s*:", schema, re.MULTILINE)
    ]
    assert not missing, f"named by the verifier but not by thumbnailCropSchema: {missing}"


def test_curator_fields_match_the_shared_schema():
    """The picks cross the same boundary, with the same silent failure waiting.

    `reason` is the whole offer — a pick without its reasoning is an unexplained recommendation,
    which is the thing ADR 0018 says this must never be. If the app's schema stops naming it, Zod
    strips it and the page renders three bare titles that claim to have been chosen for something.
    """
    from verifier.models import CuratorPick, CuratorSelection

    validation = (
        Path(__file__).resolve().parents[3] / "packages" / "core" / "src" / "validation.ts"
    ).read_text(encoding="utf-8")

    # The service speaks snake_case and the schema camelCase; only `event_id` differs.
    pick_schema = validation.split("export const curatorPickSchema", 1)[1].split("\n});", 1)[0]
    camel = {"event_id": "eventId"}
    missing = [
        field
        for field in CuratorPick.model_fields
        if not re.search(
            rf"^\s*{re.escape(camel.get(field, field))}\s*:", pick_schema, re.MULTILINE
        )
    ]
    assert not missing, f"named by the verifier but not by curatorPickSchema: {missing}"

    selection_schema = validation.split("export const curatorSelectionSchema", 1)[1].split(
        "\n});", 1
    )[0]
    missing = [
        field
        for field in CuratorSelection.model_fields
        if not re.search(rf"^\s*{re.escape(field)}\s*:", selection_schema, re.MULTILINE)
    ]
    assert not missing, f"named by the verifier but not by curatorSelectionSchema: {missing}"


def test_the_curator_is_never_told_what_is_popular():
    """The rule ADR 0018 rests on, asserted against the type rather than against one call.

    `tests/test_kurator.py` checks that no popularity signal reaches the model on a given run. This
    checks the stronger thing: that there is no field for one. A payload that cannot carry hearts
    or views cannot leak them by accident, and the separation from `/poppis` stays real rather than
    becoming a promise somebody has to remember.
    """
    from verifier.models import CuratorCandidate

    forbidden = {"hearts", "views", "heart_count", "view_count", "popularity", "rank", "score"}
    named = set(CuratorCandidate.model_fields) & forbidden
    assert not named, f"the kurator's candidates must not carry {named}"


def test_improvement_fields_match_the_shared_schema():
    """Same drop-on-the-floor hazard as extraction, on the endpoint that writes prose.

    It is the worse one to get wrong. `removed` is what the fact-checker struck out of a draft,
    and if the app's schema forgets to name it, Zod strips it — leaving a suggestion on screen with
    no record that anything was taken out of it, which is precisely the reassurance it exists to
    give.
    """
    from verifier.models import ImproveSuggestion

    validation = (
        Path(__file__).resolve().parents[3] / "packages" / "core" / "src" / "validation.ts"
    ).read_text(encoding="utf-8")
    schema = validation.split("export const improveSuggestionSchema", 1)[1].split("\n});", 1)[0]

    missing = [
        field
        for field in ImproveSuggestion.model_fields
        if not re.search(rf"^\s*{re.escape(field)}\s*:", schema, re.MULTILINE)
    ]
    assert not missing, f"named by the verifier but not by improveSuggestionSchema: {missing}"


def test_extraction_fields_match_the_shared_schema():
    """Every field the service returns must be named in the app's schema, or it is dropped.

    The app validates each extraction against `extractedEventSchema` in packages/core, and Zod
    strips what the schema does not name — silently. That is exactly how a poster listing four
    evenings kept arriving as one: the service had learned to report them and nobody downstream
    was listening. Python cannot import the TypeScript, so the two are compared here.
    """
    from verifier.models import ExtractedEvent

    validation = (
        Path(__file__).resolve().parents[3] / "packages" / "core" / "src" / "validation.ts"
    ).read_text(encoding="utf-8")
    schema = validation.split("export const extractedEventSchema", 1)[1].split("\n});", 1)[0]

    # The service speaks snake_case and the schema camelCase; only multi-word names differ.
    camel = {
        "start_time": "startTime",
        "end_time": "endTime",
        "venue_name": "venueName",
        "organizer_name": "organizerName",
        "ticket_url": "ticketUrl",
    }

    missing = [
        field
        for field in ExtractedEvent.model_fields
        if not re.search(rf"^\s*{re.escape(camel.get(field, field))}\s*:", schema, re.MULTILINE)
    ]
    assert not missing, (
        f"named by the verifier but not by extractedEventSchema: {missing}. "
        "The app will drop these without an error."
    )


def test_streamed_turn_fields_match_the_shared_schema():
    """The turns cross the boundary too, and Zod strips what a schema does not name.

    `problems` is the one that matters: it is what the fact-checker struck, and a stream that
    reports approval without the objections is an argument with one side missing — which is the
    reassurance ADR 0017 says this feature exists to give.
    """
    from verifier.models import ImproveDraft, ImproveReview

    validation = (
        Path(__file__).resolve().parents[3] / "packages" / "core" / "src" / "validation.ts"
    ).read_text(encoding="utf-8")

    for model, schema_name in (
        (ImproveDraft, "improveDraftSchema"),
        (ImproveReview, "improveReviewSchema"),
    ):
        schema = validation.split(f"export const {schema_name}", 1)[1].split("\n});", 1)[0]
        missing = [
            field
            for field in model.model_fields
            if not re.search(rf"^\s*{re.escape(field)}\s*:", schema, re.MULTILINE)
        ]
        assert not missing, f"named by the verifier but not by {schema_name}: {missing}"


def test_streamed_field_matches_the_shared_schema():
    """The field frames cross the boundary too, and Zod strips what a schema does not name.

    Both keys are load-bearing here in a way the others are not: a frame that lost `value` would
    render a label with nothing beside it, which reads as a field the model could not make out
    rather than as a frame we mishandled.
    """
    from verifier.models import ExtractedField

    validation = (
        Path(__file__).resolve().parents[3] / "packages" / "core" / "src" / "validation.ts"
    ).read_text(encoding="utf-8")
    schema = validation.split("export const extractedFieldSchema", 1)[1].split("\n});", 1)[0]

    missing = [
        field
        for field in ExtractedField.model_fields
        if not re.search(rf"^\s*{re.escape(field)}\s*:", schema, re.MULTILINE)
    ]
    assert not missing, f"named by the verifier but not by extractedFieldSchema: {missing}"


def test_every_streamed_field_is_one_the_app_can_label():
    """A field arriving under a name the browser has no label for would render as `start_time`.

    The service emits its own schema's names and `server/verifier.ts` maps them to the camelCase the
    rest of the boundary speaks. This asserts the map covers everything that can actually arrive —
    the failure it guards is cosmetic, and it is the kind nobody notices until a screenshot.
    """
    from verifier.extract import STREAMED_FIELDS

    client = (
        Path(__file__).resolve().parents[3] / "app" / "src" / "lib" / "server" / "verifier.ts"
    ).read_text(encoding="utf-8")
    # Bounded to the declaration: everything after it is ordinary code with `key: 'value'` in it,
    # and an unbounded split reads `method: 'POST'` as a field rename.
    names_block = client.split("const FIELD_NAMES", 1)[1].split("\n};", 1)[0]
    mapped = set(re.findall(r"^\s*(\w+): '(\w+)'", names_block, re.MULTILINE))
    renamed = {source for source, _ in mapped}

    component = (
        Path(__file__).resolve().parents[3]
        / "app"
        / "src"
        / "lib"
        / "components"
        / "submit"
        / "PhotoCapture.svelte"
    ).read_text(encoding="utf-8")
    labels_block = component.split("FIELD_LABEL", 1)[1].split("\n\t};", 1)[0]
    labels = set(re.findall(r"^\s*(\w+): '", labels_block, re.MULTILINE))

    for field in STREAMED_FIELDS:
        expected = dict(mapped).get(field, field)
        assert expected in labels, f"{field} arrives as {expected!r} and has no label"
    # And nothing is renamed that does not need to be.
    assert renamed <= set(STREAMED_FIELDS)
