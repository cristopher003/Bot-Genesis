"""tests/test_templating.py — the shared, safe, non-executable templating
module (openspec/changes/deterministic-http-tools). `http_tool` and `llm`
(systemPrompt) both delegate to this module; these tests exercise it
directly rather than through either node executor, per the change's
"Templating: templating.py compartido" decision and its "Safe
non-executable templating" requirement.
"""

from __future__ import annotations

import pytest
from flow_executor.errors import UnresolvedVariableError
from flow_executor.templating import (
    build_template_scope,
    extract_response_path,
    resolve_json_template,
    resolve_template,
    stringify_template_value,
)


class TestBuildTemplateScope:
    def test_exposes_input_text_and_current_text(self) -> None:
        scope = build_template_scope(input_text="hi", current_text="hola", variables={})
        assert scope["input"] == "hi"
        assert scope["text"] == "hola"

    def test_nests_variables_and_keeps_legacy_top_level_names(self) -> None:
        scope = build_template_scope(
            input_text="hi", current_text="hola", variables={"userId": "u-1"}
        )
        assert scope["variables"] == {"userId": "u-1"}
        assert scope["userId"] == "u-1"  # legacy top-level access still works


class TestResolveTemplate:
    def test_substitutes_a_legacy_top_level_reference(self) -> None:
        scope = build_template_scope(
            input_text="hi", current_text="hola", variables={"name": "Ada"}
        )
        assert resolve_template("hello {{name}}", scope, where="test") == "hello Ada"

    def test_substitutes_a_dotted_variables_reference(self) -> None:
        scope = build_template_scope(
            input_text="hi", current_text="hola", variables={"user": {"id": 42}}
        )
        assert resolve_template("id={{variables.user.id}}", scope, where="test") == "id=42"

    def test_substitutes_input_and_text(self) -> None:
        scope = build_template_scope(input_text="hi", current_text="hola", variables={})
        assert resolve_template("{{input}}/{{text}}", scope, where="test") == "hi/hola"

    def test_stringifies_non_string_values(self) -> None:
        scope = build_template_scope(input_text="hi", current_text="hola", variables={"count": 3})
        assert resolve_template("n={{count}}", scope, where="test") == "n=3"

    def test_unresolved_reference_raises_non_retryably(self) -> None:
        scope = build_template_scope(input_text="hi", current_text="hola", variables={})
        with pytest.raises(UnresolvedVariableError) as exc_info:
            resolve_template("{{missing}}", scope, where="test")
        assert exc_info.value.retryable is False

    def test_out_of_range_list_index_raises(self) -> None:
        scope = build_template_scope(
            input_text="hi", current_text="hola", variables={"items": ["a"]}
        )
        with pytest.raises(UnresolvedVariableError):
            resolve_template("{{variables.items.5}}", scope, where="test")

    @pytest.mark.parametrize(
        "unsafe_ref",
        [
            "__proto__",
            "constructor",
            "variables.__class__",
            "variables.__globals__",
            "variables..name",
        ],
    )
    def test_unsafe_segment_is_rejected(self, unsafe_ref: str) -> None:
        scope = build_template_scope(input_text="hi", current_text="hola", variables={})
        with pytest.raises(UnresolvedVariableError):
            resolve_template("{{" + unsafe_ref + "}}", scope, where="test")

    def test_no_placeholders_returns_value_unchanged(self) -> None:
        scope = build_template_scope(input_text="hi", current_text="hola", variables={})
        assert resolve_template("plain text", scope, where="test") == "plain text"


class TestResolveJsonTemplate:
    def test_whole_placeholder_preserves_object_type(self) -> None:
        scope = build_template_scope(
            input_text="hi", current_text="hola", variables={"payload": {"a": 1, "b": [True]}}
        )
        result = resolve_json_template("{{variables.payload}}", scope)
        assert result == {"a": 1, "b": [True]}
        assert isinstance(result, dict)

    def test_partial_placeholder_stringifies_the_value(self) -> None:
        scope = build_template_scope(input_text="hi", current_text="hola", variables={"id": 7})
        assert resolve_json_template("item-{{variables.id}}", scope) == "item-7"

    def test_walks_nested_dict_and_list_leaving_keys_untouched(self) -> None:
        scope = build_template_scope(
            input_text="hi", current_text="hola", variables={"sku": "ABC-1", "text_val": "hola"}
        )
        body = {"message": "{{text}}", "items": [{"sku": "{{variables.sku}}"}, "literal"]}
        assert resolve_json_template(body, scope) == {
            "message": "hola",
            "items": [{"sku": "ABC-1"}, "literal"],
        }

    def test_non_string_scalars_pass_through_untouched(self) -> None:
        scope = build_template_scope(input_text="hi", current_text="hola", variables={})
        body = {"count": 5, "active": True, "nothing": None}
        assert resolve_json_template(body, scope) == body

    def test_none_value_stays_none(self) -> None:
        scope = build_template_scope(input_text="hi", current_text="hola", variables={})
        assert resolve_json_template(None, scope) is None

    def test_unresolved_placeholder_deep_inside_body_raises_non_retryably(self) -> None:
        scope = build_template_scope(input_text="hi", current_text="hola", variables={})
        with pytest.raises(UnresolvedVariableError) as exc_info:
            resolve_json_template({"items": [{"sku": "{{missing}}"}]}, scope)
        assert exc_info.value.retryable is False


class TestStringifyTemplateValue:
    def test_string_passes_through(self) -> None:
        assert stringify_template_value("hi") == "hi"

    def test_dict_serializes_with_stable_separators(self) -> None:
        assert stringify_template_value({"a": 1, "b": [True]}) == '{"a":1,"b":[true]}'

    def test_none_serializes_as_json_null(self) -> None:
        assert stringify_template_value(None) == "null"

    def test_int_stringifies_via_str(self) -> None:
        assert stringify_template_value(42) == "42"


class TestExtractResponsePath:
    def test_extracts_nested_dotted_field(self) -> None:
        body = {"data": {"user": {"id": "abc"}}}
        assert extract_response_path(body, "data.user.id") == "abc"

    def test_extracts_indexed_list_element(self) -> None:
        body = {"items": [{"sku": "SKU-1"}, {"sku": "SKU-2"}]}
        assert extract_response_path(body, "items[0].sku") == "SKU-1"

    def test_missing_key_raises_key_error(self) -> None:
        with pytest.raises(KeyError):
            extract_response_path({"data": {}}, "data.missing")

    def test_out_of_range_index_raises_key_error(self) -> None:
        with pytest.raises(KeyError):
            extract_response_path({"items": ["only-one"]}, "items[5]")

    def test_unsafe_segment_raises_key_error(self) -> None:
        with pytest.raises(KeyError):
            extract_response_path({"__proto__": {"x": 1}}, "__proto__.x")

    def test_malformed_path_raises_key_error(self) -> None:
        with pytest.raises(KeyError):
            extract_response_path({"a": 1}, "a..b")
