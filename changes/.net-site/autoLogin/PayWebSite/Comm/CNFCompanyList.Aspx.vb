Imports System

Partial Class CNFCompanyList
    Inherits System.Web.UI.Page

    Protected Sub Page_Load(ByVal sender As Object, ByVal e As System.EventArgs) Handles Me.Load
        Try
            Dim qsCompanyId As String = Request.QueryString("companyId")
            If Not String.IsNullOrEmpty(qsCompanyId) Then
                Response.Redirect("Company.Aspx?companyId=" & qsCompanyId, False)
            Else
                Response.Redirect("Company.Aspx", False)
            End If
            Context.ApplicationInstance.CompleteRequest()
        Catch ex As Exception
            Response.Write(ex.Message)
        End Try
    End Sub
End Class

