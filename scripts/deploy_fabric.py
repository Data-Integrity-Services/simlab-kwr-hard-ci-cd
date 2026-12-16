"""Deploy the Fabric items in fabric/ to one workspace (RE-03).

Environment-specific values are replaced at deploy time from fabric/parameter.yml,
keyed by FABRIC_ENVIRONMENT (TEST or PROD). Nothing is edited by hand afterwards.
"""
import os
import sys

from azure.identity import AzureCliCredential
from fabric_cicd import (
    FabricWorkspace,
    append_feature_flag,
    publish_all_items,
    unpublish_all_orphan_items,
)

ENVIRONMENT = os.environ["FABRIC_ENVIRONMENT"]          # TEST | PROD
WORKSPACE_ID = os.environ.get("FABRIC_WORKSPACE_ID", "")

if not WORKSPACE_ID:
    sys.exit("FABRIC_WORKSPACE_ID is empty: set it as a variable on the GitHub environment.")

ITEM_TYPES = [
    "Lakehouse",
    "Warehouse",
    "Notebook",
    "Dataflow",
    "DataPipeline",
    "SemanticModel",
]

# Archived versions stay in Git for history but are never promoted.
EXCLUDE = r"^(PL_Silver_Load_v1|PL_Silver_Load_v2|NB_Silver_Entity_v2)$"

append_feature_flag("enable_shortcut_publish")              # LH_Gold.refresh_info -> WH_Config
append_feature_flag("enable_warehouse_definition_publish")  # WH_Config schemas, tables, procedures
# Lakehouse / warehouse deletion stays OFF on purpose, so a deploy can never drop data.

workspace = FabricWorkspace(
    workspace_id=WORKSPACE_ID,
    environment=ENVIRONMENT,
    repository_directory="fabric",
    item_type_in_scope=ITEM_TYPES,
    token_credential=AzureCliCredential(),
)

print(f"Deploying {ITEM_TYPES} to {ENVIRONMENT} workspace {WORKSPACE_ID}")
publish_all_items(workspace, item_name_exclude_regex=EXCLUDE)
# Remove notebooks, pipelines, dataflows and models that were deleted from Git.
unpublish_all_orphan_items(workspace, item_name_exclude_regex=EXCLUDE)
print("Deployment finished.")
