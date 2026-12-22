import sys
from unittest.mock import Mock

import pytest
from botocore.exceptions import ClientError

import publish


def test_key_is_exclusive_private_and_reused(tmp_path):
    path = tmp_path / "demo.key"
    key = publish.deployment_key(path)
    assert key == publish.deployment_key(path)
    assert len(key) >= 24
    if publish.os.name == "posix":
        assert path.stat().st_mode & 0o077 == 0


def test_existing_key_not_replaced(tmp_path):
    path = tmp_path / "demo.key"
    path.write_text("invalid")
    with pytest.raises(SystemExit):
        publish.deployment_key(path)
    assert path.read_text() == "invalid"


def test_missing_profile_stops_before_build(monkeypatch):
    monkeypatch.setattr(sys, "argv", ["publish.py", "--publish"])
    with pytest.raises(SystemExit, match="AWS_PROFILE"):
        publish.main()


@pytest.mark.parametrize("state", ["ROLLBACK_COMPLETE", "DELETE_IN_PROGRESS", "UPDATE_ROLLBACK_FAILED"])
def test_unsafe_retry_stops_before_upload(state, capsys):
    session = Mock()
    cf = session.client.return_value
    cf.describe_stacks.return_value = {"Stacks": [{"StackStatus": state}]}
    cf.describe_stack_events.return_value = {"StackEvents": [
        {"LogicalResourceId": "Site", "ResourceStatus": "CREATE_FAILED",
         "ResourceStatusReason": "private string not authorized to perform: amplify:CreateApp on a resource"},
    ]}
    with pytest.raises(SystemExit, match=state):
        publish.prepare_stack(session, "bucket", None, "private", "demo")
    cf.put_object.assert_not_called()
    cf.update_stack.assert_not_called()
    cf.delete_stack.assert_not_called()
    output = capsys.readouterr().out
    assert "private" not in output
    if state == "ROLLBACK_COMPLETE":
        assert "amplify:CreateApp" in output


def test_access_denied_is_not_a_missing_stack():
    cf = Mock()
    cf.describe_stacks.side_effect = ClientError({"Error":{"Code":"AccessDenied"}}, "DescribeStacks")
    with pytest.raises(ClientError):
        publish.stack_operation(cf, "demo")
