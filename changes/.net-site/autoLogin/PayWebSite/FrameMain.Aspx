<%@ Page Language="VB" AutoEventWireup="false" CodeFile="FrameMain.Aspx.vb" Inherits="FrameMain" %>
<%@ Register TagPrefix="CCPL" Namespace="CCPL.AccordianMenu" Assembly="CCPL.AccordianMenu" %>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">

<head runat="server">
	<title>.: <%=Application("SystemName")%> :.</title>
	<link rel="shortcut icon" href="images/favicon.ico">
	<link href="styles/compserv.css" rel="stylesheet">
	<script>
		window.parent.postMessage(
			{
				type: 'IFRAME_URL_CHANGE',
				url: window.location.href
			},
			'*'
		);
	</script>
	<script>
		var loadPage = function (record) {
			var pnl = Ext.getCmp("Rightpnl");
			var Pageurl = record.data.id;
			if (Pageurl != undefined) {
					Pageurl = Pageurl.substring(10,parseInt(Pageurl.length))
					pnl.load(Pageurl);
			}
		};
		
		var loadModulePage = function(url) {
	        var pnl = Ext.getCmp("Rightpnl");
	        var Pageurl = url;
	        if (Pageurl != undefined) {
	            pnl.load(Pageurl);
	        }
	    };

		var SignOut = function() {
		  window.location.href = "SignOut.Aspx";
		};
	</script>
</head>

<body>
    <form id="form1" runat="server">
    <div>
        <asp:PlaceHolder ID="phMenu" runat="server"></asp:PlaceHolder>
        <CCPL:AccordianMenu ID ="AccMenu" runat="server"></CCPL:AccordianMenu>
    </div>
    </form>
</body>
</html>

<script language="JavaScript" src="scripts/CommanFunctions.js"> </script>