import React from "react";
import PropTypes from "prop-types";
import {connect} from "react-redux";
import {Button} from "react-bootstrap";
import {
    retrieveMetaData,
    bindExternalAsset,
    unbindExternalAsset,
    clearExternalBindingStatus,
    externalBindingKey,
    EXTERNAL_BINDING_META_KEY_SYSTEM as META_KEY_SYSTEM,
    EXTERNAL_BINDING_META_KEY_ID as META_KEY_ID
} from "../../../../../actions/ModellerActions";

/*
 * Generic "external asset binding" widget
 *
 * Binding state lives in asset metadata under these reserved generic keys:
 *   externalBinding.system  -> provider name (e.g. the capability's providerName)
 *   externalBinding.id      -> the external identifier the user typed
 *
 * Unbound: a text input for the external id + a "Link" button.
 * Bound:   shows the linked id + "Unlink" and "Refresh" buttons.
 *
 * Link/Refresh call the ADAPTOR's bind endpoint, which fetches the external
 * properties, translates them and applies the impacts/TWAs to the asset. The
 * widget itself records the binding metadata (above keys) on success and clears
 * it on Unlink.
 * Applied impacts/TWAs are left as-is on Unlink.
 */

class ExternalBindingPanel extends React.Component {

    constructor(props) {
        super(props);
        this.state = {
            inputId: ""
        };
        this.onChangeInput = this.onChangeInput.bind(this);
        this.onClickLink = this.onClickLink.bind(this);
        this.onClickUnlink = this.onClickUnlink.bind(this);
        this.onClickRefresh = this.onClickRefresh.bind(this);
        this.getMetaData();
    }

    /* Status line ({type, text, busy}) of this asset, kept in the store so that it follows the asset. */
    getStatus() {
        let asset = this.props.asset;
        if (!asset) return null;
        return this.props.statuses[externalBindingKey(this.props.modelId, asset.id)] || null;
    }

    callAdaptorBind(externalId) {
        let capability = this.props.capability;
        this.props.dispatch(bindExternalAsset(this.props.modelId, this.props.asset.id, externalId,
            capability.providerName, capability.providerLabel));
    }

    componentDidUpdate(prevProps) {
        if (this.props.asset && prevProps.asset && prevProps.asset.id !== this.props.asset.id) {
            this.setState({inputId: ""});
            // Leaving an asset fades its status line (unless a request is still running)
            this.props.dispatch(clearExternalBindingStatus(this.props.modelId, prevProps.asset.id));
            this.getMetaData();
        }
    }

    getMetaData() {
        if (this.props.asset) {
            this.props.dispatch(retrieveMetaData(this.props.modelId, this.props.asset));
        }
    }

    /* Returns {system, id} from the asset's metadata, or null if unbound. */
    getBinding() {
        let metaData = this.props.metaData;
        if (!this.props.asset || !metaData) return null;
        let system = metaData.find((m) => m.key === META_KEY_SYSTEM);
        let id = metaData.find((m) => m.key === META_KEY_ID);
        if (system && id && id.value) {
            return {system: system.value, id: id.value};
        }
        return null;
    }

    onChangeInput(e) {
        this.setState({inputId: e.target.value});
    }

    onClickLink() {
        let id = this.state.inputId.trim();
        if (!id) return;
        this.callAdaptorBind(id);
    }

    onClickUnlink() {
        this.props.dispatch(unbindExternalAsset(this.props.modelId, this.props.asset.id));
    }

    onClickRefresh() {
        let binding = this.getBinding();
        if (binding) {
            this.callAdaptorBind(binding.id);
        }
    }

    renderUnbound(canEdit, busy) {
        let label = this.props.capability.providerLabel;
        return (
            <div>
                <p>Not linked to {label}.</p>
                {canEdit &&
                    <div style={{display: "flex", gap: "0.5em", alignItems: "center"}}>
                        <input type="text"
                               placeholder={`${label} id`}
                               value={this.state.inputId}
                               onChange={this.onChangeInput}
                               style={{flex: 1}}/>
                        <Button bsStyle="primary" bsSize="small"
                                disabled={!this.state.inputId.trim() || busy}
                                onClick={this.onClickLink}>
                            Link
                        </Button>
                    </div>
                }
            </div>
        );
    }

    renderBound(binding, canEdit, busy) {
        let label = this.props.capability.providerLabel;
        return (
            <div>
                <p>Linked to {label}: <b>{binding.id}</b></p>
                {canEdit &&
                    <div style={{display: "flex", gap: "0.5em"}}>
                        <Button bsStyle="default" bsSize="small" disabled={busy}
                                onClick={this.onClickRefresh}>
                            Refresh
                        </Button>
                        <Button bsStyle="danger" bsSize="small" disabled={busy}
                                onClick={this.onClickUnlink}>
                            Unlink
                        </Button>
                    </div>
                }
            </div>
        );
    }

    render() {
        let canEdit = this.props.authz && this.props.authz.userEdit;        
        let loaded = !!(this.props.asset && this.props.metaData);
        let binding = this.getBinding();
        let msg = this.getStatus();
        let busy = !!(msg && msg.busy);
        return (
            <div className="asset-controls detail-list">
                <div className="container-fluid">
                    {!loaded ? <p>Loading…</p> : binding ? this.renderBound(binding, canEdit, busy) : this.renderUnbound(canEdit, busy)}
                    {msg &&
                        <p style={{marginTop: "0.5em", color: msg.type === "error" ? "#a94442" : "#31708f"}}>
                            {busy && <i className="fa fa-cog fa-spin" style={{marginRight: "0.4em"}} />}
                            {msg.text}
                        </p>
                    }
                </div>
            </div>
        );
    }
}

ExternalBindingPanel.propTypes = {
    modelId: PropTypes.string,
    asset: PropTypes.object,
    authz: PropTypes.object,
    capability: PropTypes.object,   // {providerName, providerLabel}
    statuses: PropTypes.object,
    metaData: PropTypes.array,      // the asset's metadata, undefined until retrieved
    dispatch: PropTypes.func
};

ExternalBindingPanel.defaultProps = {
    statuses: {}
};

// The metadata is passed as its own prop: the reducers set it on the asset object in place, which connect()
// does not see as a change (same asset object), so the panel would not re-render when it arrives.
const mapStateToProps = (state, ownProps) => {
    let asset = ownProps.asset && state.modeller.model.assets.find((a) => a.id === ownProps.asset.id);
    return {
        statuses: state.modeller.externalBindingStatus,
        metaData: asset ? asset.metaData : undefined
    };
};

export default connect(mapStateToProps)(ExternalBindingPanel);
