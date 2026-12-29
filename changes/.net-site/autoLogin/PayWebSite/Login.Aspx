<%@ Page Language="VB" AutoEventWireup="false" CodeFile="Login.Aspx.vb" Inherits="Login" %>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<%@ Register Assembly="AjaxControlToolkit" Namespace="AjaxControlToolkit" TagPrefix="ajaxToolkit" %>

<html lang="en">
<head id="Head1" runat="server">
<meta http-equiv="X-UA-Compatible" content="IE=7" />
<title>.: <%=Application("SystemName")%> :.</title>
<link href="Styles/Login.css" rel="stylesheet" type="text/css" />
<link rel="shortcut icon" href="images/favicon.ico">
	<script>
		window.parent.postMessage(
			{
				type: 'IFRAME_URL_CHANGE',
				url: window.location.href
			},
			'*'
		);
	</script>
</head>
<body onload="init();" bgcolor="#FFFFFF">
<form id="Loginform" name="Loginform" method="post" runat="server">
<ajaxToolkit:ToolkitScriptManager runat="Server" EnablePartialRendering="true" ID="ScriptManager1" />
<div id="container">
	<table border="0" cellspacing="0" cellpadding="0" style="width: 100%; height: 100%">
		<tr>
			<td width="100%" colspan="100" class="LoginHeaderImageR" style="height: 22px; width: 100%;" valign="top">
			</td>
		</tr>
		<tr>
			<td width="25%" align="Left" valign="middle">
				<img id="imgCompLogo" src="images/BwaysLogo.png" style="border-width:0px;"/>
			</td>
			<td width="50%" align="center" valign="middle">
				<h1 class="h1"><%=Application("CompanyName")%></h1>
			</td>
			<td width="24%" align="right" valign="middle"> &nbsp;
			</td>
			<td width="01%" align="right" valign="middle"> &nbsp;</td>
		</tr>
		<tr>
			<td width="100%" colspan="100" class="LoginHeaderImage" style="height: 22px; width: 100%;" valign="top">
			</td>
		</tr>
	</table>
</div>

<div id="content">
	<table border="0" cellspacing="0" cellpadding="0" style="width: 100%; height: 100%">
		<tr>
			<td width="100%" colspan="100%" align="center" valign="top"> &nbsp; </td>
		</tr>
		<tr>
			<td>
				<table width="98%" border="0" align="center" cellpadding="0" cellspacing="0">
					<tr>
						<td>
							<table width="100%" border="0" cellspacing="0" cellpadding="0">
								<tr>
									<td width="50%" height="150" colspan="60" align="center" valign="top">
										<table width="80" border="0" align="center" cellpadding="0" cellspacing="0">
											<tr>
												<td width="100%" height="350" align="center" valign="center">
													<img id="SystemLogo" src="images/BWaysPay.gif" style="border-width:0px;"/>
												</td>
											</tr>
										</table>
									</td>
									<td align="right">
										<table width="380" border="0" align="left" cellpadding="0" cellspacing="0">
											<tr>
												<td width="380" height="40" valign="top" class="Loginboxhead">
													&nbsp;
												</td>
											</tr>
											<tr>
												<td>
													<table width="100%" border="0" cellspacing="0" cellpadding="0">
														<tr>
															<td width="05" height="150" class="Loginboxbgleft">
																&nbsp;
															</td>
															<td valign="top" bgcolor="#F3F3F3">
																<table width="350" border="0" align="center" cellpadding="0" cellspacing="0">
																	<tr>
																		<td height="10" colspan="2" align="left" valign="top" class="style5">
																		</td>
																	</tr>
																	<tr>
																		<td height="30" colspan="2" align="left" valign="top" class="style5">
																			<b>Welcome !</b>
																		</td>
																	</tr>
																	<tr>
																		<td colspan="2" align="left" valign="top" class="style1">
																			To access the <b><%=Application("SystemName")%></b>, Please enter your User Name, Password and click Sign In
																		</td>
																	</tr>
																	<tr>
																		<td height="10" colspan="2" align="left" valign="top">
																		</td>
																	</tr>
																	<tr>
																		<td width="100" height="20" align="left" valign="middle" class="style1">
																			<b>User Name:</b>
																		</td>
																		<td height="20" align="left" valign="top">
																			<Input Type="Text" Id="txtUserId" Name="txtUserId" Maxlength="50" Value="" TabIndex="1" style="width:145px;" class="TextboxLogin">
																		</td>
																	</tr>
																	<tr>
																		<td height="2" colspan="2" align="left" valign="middle" class="style1">
																		</td>
																	</tr>
																	<tr>
																		<td height="20" align="left" valign="middle" class="style1">
																			<b>Password:</b>
																		</td>
																		<td height="20" align="left" valign="top">
																			<input name="txtPassword" type="password" id="txtPassword" Name="txtpassword" TabIndex="2" class="PasswordLogin" autocomplete="off" style="width:145px;" onkeyup="checkCapsWarning(event)" onfocus="checkCapsWarning(event)" onblur="removeCapsWarning()" OnPaste="return false"/>
																			<div style="display:none;color: red;font-family: Verdana;font-size: 10px" id="capsIndicator"> Caps Lock is on!</div>
																		</td>
																	</tr>
																	<tr>
																		<td height="20" align="left" valign="middle" class="style1">&nbsp;</td>
																		<td height="20" align="left" valign="top">
																			<Font Color="RGB(255,7,0)"> <div Id="divError" Name="divError" RunAt="Server"> </Div> </font>
																		</td>
																	</tr>
																	<tr>
																		<td height="20" align="left" valign="middle" class="style1">
																			&nbsp;
																		</td>
																		<td height="20" align="left" valign="top">
																			<table width="100%" border="0" cellspacing="0" cellpadding="4">
																				<tr>
																					<td width="120">
																						<div align="left" style="width: 192px">
																							<asp:ImageButton AlternateText="Sign In" Id="btnEnter" tabindex="3" Name="btnEnter"  ImageUrl="Images/signin.gif" ImageAlign="left" cssClass="ImageButton" Runat="Server" AccessKey="S" OnClick="btnEnter_Click"/>
																						</div>
																					</td>
																				</tr>
																			</table>
																		</td>
																	</tr>
																</table>
															</td>
															<td width="5" height="150" class="Loginboxbgright">
																&nbsp;
															</td>
														</tr>
													</table>
												</td>
											</tr>
											<tr>
												<td width="380" height="17" class="Loginboxfoot">
												</td>
											</tr>
										</table>
									</td>
								</tr>
							</table>
						</td>
					</tr>
				</table>
			</td>
		</tr>
	</table>
</div>

<div id="footer">
	<table border="0" cellspacing="0" cellpadding="0" style="width: 100%; height: 100%">
		<tr>
			<td width="100%" colspan="100" class="HomeFooterTD_BG">
				<table cellpadding="0" cellspacing="0" style="width: 100%;">
					<tr>
						<td width="100%" colspan="100">
							<table cellpadding="0" cellspacing="0" style="width: 100%;">
								<tr>
									<td width="100%" colspan="100" height="20" align="center" valign="middle" class="HomeFooterBG">
										<span id="lblCopyRight" class="FooterText"><b>© Compserv Consultant Pvt. Ltd., Kolhapur &nbsp;&nbsp; Phone No. : 0231-2663797 &nbsp;&nbsp; www.compservtech.com &nbsp;&nbsp;&nbsp;</b></span>
									</td>
								</tr>
							</table>
						</td>
						<td width="27px" height="20px" class="LoginRightArrow">
						</td>
					</tr>
				</table>
			</td>
		</tr>
	</table>
</div>
</form>
</body>
</html>

<script type="text/javascript">
	function init() {

        // Auto-fill from server log (existing logic)
        <% If dsLog.Tables.Count > 0 AndAlso dsLog.Tables(0).Rows.Count > 0 Then %>
			document.getElementById("txtUserId").value =
		"<%= dsLog.Tables(0).Rows(0)("User_Code").ToString() %>";
        <% End If %>

        // Auto-fill from QueryString (URL)
        var qsUser = "<%= Request.QueryString("UserName") %>";
		var qsPass = "<%= Request.QueryString("Password") %>";

		if (qsUser !== "" && qsPass !== "") {
			document.getElementById("txtUserId").value = qsUser;
			document.getElementById("txtPassword").value = qsPass;

			// Auto-click login button
			setTimeout(function () {
				document.getElementById("<%= btnEnter.ClientID %>").click();
			}, 300);
		}

		// Default ADMIN if empty
		if (document.getElementById("txtUserId").value === "") {
			document.getElementById("txtUserId").value = "ADMIN";
		}

		document.getElementById("txtUserId").focus();
		document.getElementById("txtUserId").select();

		// Full height container
		var newHeight = document.body.clientHeight;
		document.getElementById("container").style.height = newHeight + "px";
	}
</script>

<script>
	var capsLockEnabled = null

	function getChar(e) {
		if (e.which == null) {
			return String.fromCharCode(e.keyCode) // IE
		}
		if (e.which!=0 && e.charCode!=0) {
			return String.fromCharCode(e.which)   // rest
		}
	  return null
	}

	document.onkeydown = function(e) {
		e = e || event
		if (e.keyCode == 20 && capsLockEnabled !== null) {
			capsLockEnabled = !capsLockEnabled
		}
	}

	document.onkeypress = function(e) {
		e = e || event

		var chr = getChar(e)
		if (!chr) return // special key

		if (chr.toLowerCase() == chr.toUpperCase()) {
			// caseless symbol, like whitespace
			// can't use it to detect Caps Lock
		return
		}
		capsLockEnabled = (chr.toLowerCase() == chr &&e.shiftKey) || (chr.toUpperCase() == chr && !e.shiftKey)
	}

	function checkCapsWarning() {
	  document.getElementById("capsIndicator").style.display =capsLockEnabled ? "block" : "none"
	}

	function removeCapsWarning() {
	  document.getElementById("capsIndicator").style.display ="none"
	}

</script>