<%@ Page Language="VB" AutoEventWireup="false" CodeFile="CNFCompanyList.Aspx.vb" Inherits="CNFCompanyList" %>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head runat="server">
    <title>Company List</title>
    <script type="text/javascript">
        window.parent.postMessage(
            {
                type: 'IFRAME_URL_CHANGE',
                url: window.location.href
            },
            '*'
        );
    </script>
</head>
<body>
    <form id="form1" runat="server">
    <div>
    </div>
    </form>
</body>
</html>

