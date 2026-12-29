Imports System
Imports System.Data
Imports System.Web.UI
Imports CCPL.WebCommMethods

Partial Class Company
    Inherits System.Web.UI.Page

    Protected Sub Page_Load(ByVal sender As Object, ByVal e As System.EventArgs) Handles Me.Load
        Try
            Dim qsCompanyId As String = Request.QueryString("companyId")

            If Not String.IsNullOrEmpty(qsCompanyId) Then
                Dim objCommMethod As New WebCommMethods()
                Dim dsCompanyDetails As DataSet = objCommMethod.GetTableFields(qsCompanyId, "CNFCOMPANY", "CNFCOMPANY.* , ISNULL(CNFCOMPANY.ADDRESS1,'') + ' '+ ISNULL(CNFCOMPANY.ADDRESS2,'') + ' '+ ISNULL(CNFCOMPANY.CITY_NAME,'')+ ' '+ ISNULL(CNFCOMPANY.PINCODE,'') AS ADDRESS, CNFCOMPANY.CURRENCY, CNFCOMPANY.SHORTDATE_FORMAT", "COMPANY_ID = " & qsCompanyId)

                If dsCompanyDetails.Tables.Count > 0 AndAlso dsCompanyDetails.Tables(0).Rows.Count > 0 Then
                    Cache(Session.SessionID & "CompanyId") = qsCompanyId
                    If dsCompanyDetails.Tables(0).Columns.Contains("NAME") AndAlso Not IsDBNull(dsCompanyDetails.Tables(0).Rows(0).Item("NAME")) Then
                        Cache(Session.SessionID & "CompanyName") = dsCompanyDetails.Tables(0).Rows(0).Item("NAME")
                    End If
                    Cache(Session.SessionID & "CompanyShortName") = dsCompanyDetails.Tables(0).Rows(0).Item("SHORT_NAME")
                    Cache(Session.SessionID & "CompanyAddress")   = dsCompanyDetails.Tables(0).Rows(0).Item("ADDRESS")
                    Cache(Session.SessionID & "CompanyPhone")     = "Phone No. " & dsCompanyDetails.Tables(0).Rows(0).Item("PHONE_NO")
                    Cache(Session.SessionID & "CompanyFax")       = dsCompanyDetails.Tables(0).Rows(0).Item("FAX")
                    Cache(Session.SessionID & "CompanyEmail")     = dsCompanyDetails.Tables(0).Rows(0).Item("EMAIL_ID")
                    Cache(Session.SessionID & "CompanyWebSite")   = dsCompanyDetails.Tables(0).Rows(0).Item("WEBSITE")
                    Cache(Session.SessionID & "Currency")         = dsCompanyDetails.Tables(0).Rows(0).Item("CURRENCY")
                    Cache(Session.SessionID & "DateFormat")       = dsCompanyDetails.Tables(0).Rows(0).Item("SHORTDATE_FORMAT")

                    Response.Redirect("../FrameMain.Aspx", False)
                    Context.ApplicationInstance.CompleteRequest()
                    Exit Sub
                End If
            End If
        Catch ex As Exception
            Response.Write(ex.Message)
        End Try
    End Sub
End Class

